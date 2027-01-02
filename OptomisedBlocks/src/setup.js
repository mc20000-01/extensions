// A function is a private block container. "add blocks" copies the C block's
// contents into it, "run" starts a thread on that container, so TurboWarp
// compiles it once and reuses the result until the function is edited.
export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Optomised Blocks must run unsandboxed");
  }

  const vm = Scratch.vm;
  const rt = vm.runtime;
  const F = new Map(); // name -> { stmts, container, dirty, first, defaultRunMode }
  const anon = new Map(); // C block id -> { fn, sig, epoch }
  const snaps = new Map(); // C block id -> { stmts, epoch }
  const queue = []; // deferred runs: { fn, target, count }
  const pool = []; // reusable threads that finished synchronously
  const POOL_MAX = 64;
  const WARP_BUDGET_MS = 500;
  let uid = 0;
  let epoch = 0;
  let Thread;
  let Blocks;
  const nid = () => "cf" + (uid++).toString(36);

  // Interpreter mode looks up branches, next blocks, and procedures through
  // target.blocks, not thread.blockContainer. Let function containers answer
  // those lookups while their threads run, then fall back to the real target.
  const LOOKUPS = [
    "getBlock",
    "getBranch",
    "getNextBlock",
    "getProcedureDefinition",
    "getProcedureParamNamesAndIds",
    "getProcedureParamNamesIdsAndDefaults",
    "getTopLevelScript",
  ];
  const containerOrig = new WeakMap();
  const lookupStates = new WeakMap();

  const attachContainer = (c) => {
    c._obAttached = true;
    const orig = {};
    for (const m of LOOKUPS) orig[m] = c[m].bind(c);
    containerOrig.set(c, orig);
    for (const m of LOOKUPS) {
      c[m] = function (...args) {
        const r = orig[m](...args);
        if (r) return r;
        const fb = c._obFallbackBlocks;
        return fb ? fb[m](...args) : r;
      };
    }
  };

  const enterLookup = (target, c) => {
    let state = lookupStates.get(target);
    if (!state) {
      const blocks = target.blocks;
      state = { target, blocks, own: {}, orig: {}, stack: [] };
      for (const m of LOOKUPS) {
        state.own[m] = Object.prototype.hasOwnProperty.call(blocks, m)
          ? blocks[m]
          : null;
        state.orig[m] = blocks[m].bind(blocks);
        blocks[m] = function (...args) {
          for (let i = state.stack.length - 1; i >= 0; i--) {
            const r = containerOrig.get(state.stack[i])[m](...args);
            if (r) return r;
          }
          return state.orig[m](...args);
        };
      }
      lookupStates.set(target, state);
    }
    state.stack.push(c);
    return state;
  };

  const leaveLookup = (state, c) => {
    const i = state.stack.lastIndexOf(c);
    if (i !== -1) state.stack.splice(i, 1);
    if (state.stack.length) return;
    for (const m of LOOKUPS) {
      if (state.own[m] !== null) state.blocks[m] = state.own[m];
      else delete state.blocks[m];
    }
    lookupStates.delete(state.target);
  };

  const seq = rt.sequencer;
  if (!seq._obPatched) {
    const origStep = seq.stepThread;
    seq.stepThread = function (thread) {
      const c = thread && thread.blockContainer;
      if (!thread || !thread._obFn || !thread.target || !thread.target.blocks || !c || !c._obAttached) {
        return origStep.call(this, thread);
      }
      const state = enterLookup(thread.target, c);
      const prevFb = c._obFallbackBlocks;
      c._obFallbackBlocks = thread.target.blocks;
      try {
        return origStep.call(this, thread);
      } finally {
        c._obFallbackBlocks = prevFb;
        leaveLookup(state, c);
      }
    };
    seq._obPatched = true;
  }

  // any real project edit invalidates snapshots
  rt.on("PROJECT_CHANGED", () => {
    epoch++;
  });

  const init = (util) => {
    Thread = Thread || util.thread.constructor;
    Blocks = Blocks || util.target.blocks.constructor;
  };

  const get = (name) => {
    name = String(name);
    let fn = F.get(name);
    if (!fn) {
      fn = {
        stmts: [],
        container: null,
        dirty: true,
        first: null,
        defaultRunMode: "now",
      };
      F.set(name, fn);
      return [fn, true];
    }
    return [fn, false];
  };

  // Structure-preserving clone for plain block records. This avoids the
  // stringify/parse round trip for every nested input, field and mutation.
  const cloneDeep = (value) => {
    if (Array.isArray(value)) {
      const out = new Array(value.length);
      for (let i = 0; i < value.length; i++) out[i] = cloneDeep(value[i]);
      return out;
    }
    if (value && typeof value === "object") {
      const out = {};
      for (const key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          out[key] = cloneDeep(value[key]);
        }
      }
      return out;
    }
    return value;
  };

  // copy one block and everything nested in its inputs
  const collect = (src, id, out, followNext) => {
    const b = src.getBlock(id);
    if (!b || out[id]) return;
    out[id] = cloneDeep(b);
    for (const k in b.inputs) {
      const inp = b.inputs[k];
      if (inp.block) collect(src, inp.block, out, true);
      if (inp.shadow && inp.shadow !== inp.block)
        collect(src, inp.shadow, out, true);
    }
    if (followNext && b.next) collect(src, b.next, out, true);
  };

  // snapshot the substack of the C block that is running (cached per epoch)
  const capture = (th) => {
    const cid = th.peekStack();
    const hit = snaps.get(cid);
    if (hit && hit.epoch === epoch) return [cid, hit.stmts];
    const src = th.blockContainer;
    const blk = src.getBlock(cid);
    let id = blk && blk.inputs.SUBSTACK && blk.inputs.SUBSTACK.block;
    const stmts = [];
    while (id) {
      const blocks = {};
      collect(src, id, blocks, false);
      blocks[id].next = null;
      stmts.push({ root: id, blocks });
      id = src.getBlock(id).next;
    }
    snaps.set(cid, { stmts, epoch });
    return [cid, stmts];
  };

  const build = (fn) => {
    const c = new Blocks(rt, true);
    c.emitProjectChanged = () => {}; // do not flag the project as modified
    let prev = null;
    fn.first = null;
    for (const snap of fn.stmts) {
      const map = {};
      for (const old in snap.blocks) map[old] = nid();
      for (const old in snap.blocks) {
        const b = cloneDeep(snap.blocks[old]);
        b.id = map[old];
        b.parent = b.parent && map[b.parent] ? map[b.parent] : null;
        b.next = b.next && map[b.next] ? map[b.next] : null;
        b.topLevel = false;
        for (const k in b.inputs) {
          const i = b.inputs[k];
          if (i.block) i.block = map[i.block] || i.block;
          if (i.shadow) i.shadow = map[i.shadow] || i.shadow;
        }
        c.createBlock(b);
      }
      const root = c.getBlock(map[snap.root]);
      if (prev) {
        c.getBlock(prev).next = root.id;
        root.parent = prev;
      } else {
        root.topLevel = true;
        c._addScript(root.id);
        fn.first = root.id;
      }
      prev = root.id;
    }
    c.resetCache();
    attachContainer(c);
    fn.container = c;
    fn.dirty = false;
  };

  const resetThread = (t, fn, target, warp) => {
    t.topBlock = fn.first;
    t.stack.length = 0;
    t.stackFrames.length = 0;
    t.status = 0;
    t.isKilled = false;
    t.stackClick = false;
    t.updateMonitor = false;
    t.target = target;
    t.blockContainer = fn.container;
    t.requestScriptGlowInFrame = false;
    t.blockGlowInFrame = null;
    t.warpTimer = null;
    t.justReported = null;
    t.triedToCompile = false;
    t.isCompiled = false;
    t.timer = null;
    t.generator = null;
    t.compiledFunction = null;
    t.executableHat = false;
    t.compatibilityStackFrame = null;
    t._obFn = fn;
    t.pushStack(fn.first);
    if (warp) t.peekStackFrame().warpMode = true;
  };

  const recycle = (t) => {
    if (pool.length < POOL_MAX) {
      // drop references to the last run before keeping the object
      t.stack.length = 0;
      t.stackFrames.length = 0;
      t.target = null;
      t.blockContainer = null;
      t.generator = null;
      t.compiledFunction = null;
      t.compatibilityStackFrame = null;
      t._obFn = null;
      pool.push(t);
    }
  };

  // TurboWarp's compiler keeps the current thread in a closed-over variable.
  // Stepping an inner compiled thread replaces it, so point it back at the
  // caller before returning to the outer compiled script.
  const restoreCaller = (caller) => {
    if (!caller || !caller.isCompiled || !caller.generator) return;
    try {
      rt.sequencer.stepThread(caller);
    } catch (e) {
      if (!/already running/i.test(String(e && e.message))) {
        console.warn("[optomisedblocks] caller restore failed", e);
      }
    }
  };

  // step a function once. returns the thread if it is still alive
  const execNow = (fn, target, warp, caller) => {
    if (!fn.stmts.length) return null;
    if (fn.dirty || !fn.container) build(fn);
    let t = pool.pop();
    if (t) {
      resetThread(t, fn, target, warp);
    } else {
      t = new Thread(fn.first);
      t.target = target;
      t.stackClick = false;
      t.updateMonitor = false;
      t.blockContainer = fn.container;
      t._obFn = fn;
      t.pushStack(fn.first);
      if (warp) t.peekStackFrame().warpMode = true;
    }
    if (rt.compilerOptions && rt.compilerOptions.enabled) t.tryCompile(); // cached in fn.container
    const seq = rt.sequencer;
    const prev = seq.activeThread;
    try {
      seq.stepThread(t);
      if (warp && t.status === 0) {
        // keep stepping yields from loops until done or the warp budget ends
        const deadline = performance.now() + WARP_BUDGET_MS;
        while (t.status === 0 && performance.now() < deadline) {
          seq.stepThread(t);
        }
      }
    } finally {
      if (t.isCompiled) restoreCaller(caller);
      seq.activeThread = prev;
    }
    if (t.status === 4) {
      recycle(t);
      return null;
    }
    return t;
  };

  const waitDone = (t) =>
    new Promise((res) => {
      const chk = () => {
        if (t.status === 4 || !rt.threads.includes(t)) {
          rt.off("AFTER_EXECUTE", chk);
          res();
        }
      };
      rt.on("AFTER_EXECUTE", chk);
    });

  // run a function count times. stays synchronous unless a run yields
  const runRepeats = (fn, target, count, warp, caller) => {
    for (let i = 0; i < count; i++) {
      const t = execNow(fn, target, warp, caller);
      if (!t) continue;
      rt.threads.push(t); // yielded (wait, loop): the engine continues it
      const rest = count - i - 1;
      // Later repeats run after this call has returned, so there is no caller
      // generator to restore then.
      return (async () => {
        await waitDone(t);
        if (t.status === 4) recycle(t);
        for (let j = 0; j < rest; j++) {
          const u = execNow(fn, target, warp, null);
          if (!u) continue;
          rt.threads.push(u);
          await waitDone(u);
          if (u.status === 4) recycle(u);
        }
      })();
    }
    return undefined;
  };

  // end of frame: every main script has already run
  rt.on("AFTER_EXECUTE", () => {
    if (!queue.length) return;
    const items = queue.splice(0, queue.length);
    for (const it of items) {
      const count = it.count > 0 ? it.count : 1;
      for (let i = 0; i < count; i++) {
        try {
          const t = execNow(it.fn, it.target);
          if (t) rt.threads.push(t); // yielded (wait, loop): the engine continues it
        } catch (e) {
          console.warn("[optomisedblocks] deferred run failed", e);
          break;
        }
      }
    }
  });

  const anonFn = (th) => {
    const [cid, stmts] = capture(th);
    const hit = anon.get(cid);
    if (hit && hit.epoch === epoch) return hit.fn;
    const sig = JSON.stringify(stmts);
    if (hit && hit.sig === sig) {
      hit.epoch = epoch; // unchanged: keep the container and its compiled code
      return hit.fn;
    }
    const fn = { stmts, container: null, dirty: true, first: null };
    anon.set(cid, { fn, sig, epoch });
    return fn;
  };
}
