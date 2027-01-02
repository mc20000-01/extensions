import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("OptomisedBlocks", async (t) => {
  class FakeBlocks {
    constructor(rt, preview) {
      this.runtime = rt;
      this.preview = preview;
      this.blocks = new Map();
      this.scripts = [];
      this.cacheReset = 0;
    }
    createBlock(block) {
      this.blocks.set(block.id, block);
    }
    getBlock(id) {
      return this.blocks.get(id) || null;
    }
    getBranch() {
      return null;
    }
    getNextBlock(id) {
      const block = this.blocks.get(id);
      return block ? block.next : null;
    }
    getProcedureDefinition() {
      return null;
    }
    getProcedureParamNamesAndIds() {
      return [];
    }
    getProcedureParamNamesIdsAndDefaults() {
      return [];
    }
    getTopLevelScript() {
      return null;
    }
    _addScript(id) {
      this.scripts.push(id);
    }
    resetCache() {
      this.cacheReset += 1;
    }
  }

  class FakeThread {
    constructor(topBlock) {
      this.topBlock = topBlock;
      this.stack = [];
      this.stackFrames = [];
      this.status = 0;
      this.target = null;
      this.blockContainer = null;
    }
    pushStack(id) {
      this.stack.push(id);
      this.stackFrames.push({ warpMode: false });
    }
    peekStackFrame() {
      if (!this.stackFrames.length) this.stackFrames.push({ warpMode: false });
      return this.stackFrames[this.stackFrames.length - 1];
    }
    peekStack() {
      return this.stack[this.stack.length - 1];
    }
  }

  let steps = 0;
  const seenContainers = [];
  let sawLookup = false;
  let cleanedLookup = false;
  let runtime;
  const env = await loadExtension("OptomisedBlocks", {
    configure(context) {
      runtime = context.runtime;
      context.runtime.sequencer.stepThread = function stepThread(thread) {
        steps += 1;
        if (thread._obFn && thread.blockContainer) {
          const container = thread.blockContainer;
          seenContainers.push(container);
          const first = thread.topBlock;
          const own = container.getBlock(first);
          const throughTarget = thread.target && thread.target.blocks.getBlock(first);
          if (own && throughTarget === own) sawLookup = true;
        }
        thread.status = 4;
      };
    },
  });

  const sourceBlocks = new Map();
  const makeBlock = (id, fields = {}, inputs = {}, next = null, parent = null, shadow = false) => ({
    id,
    fields,
    inputs,
    next,
    parent,
    shadow,
    mutation: { tagName: "mutation", children: [{ value: "x" }] },
  });
  sourceBlocks.set("c1", {
    id: "c1",
    fields: { FUNC_NAME: ["f", null] },
    inputs: { SUBSTACK: { block: "b1" } },
    next: null,
    parent: null,
    shadow: false,
    mutation: null,
  });
  sourceBlocks.set(
    "b1",
    makeBlock("b1", { NUM: ["42", null] }, { VALUE: { shadow: "s1" } }, "b2", "c1"),
  );
  sourceBlocks.set("s1", makeBlock("s1", { NUM: ["7", null] }, {}, null, "b1", true));
  sourceBlocks.set("b2", makeBlock("b2", { TEXT: ["hello", null] }, {}, null, "b1"));
  sourceBlocks.set("c2", {
    id: "c2",
    fields: {},
    inputs: { SUBSTACK: { block: "b3" } },
    next: null,
    parent: null,
    shadow: false,
    mutation: null,
  });
  sourceBlocks.set("b3", makeBlock("b3", { NUM: ["9", null] }, {}, null, "c2"));
  const source = {
    getBlock(id) {
      return sourceBlocks.get(id) || null;
    },
  };

  const target = {
    id: "sprite",
    isStage: false,
    isOriginal: true,
    sprite: { name: "Sprite1" },
    blocks: new FakeBlocks(runtime, false),
  };
  runtime.targets.push(target);

  const caller = new FakeThread("caller");
  caller.blockContainer = source;
  caller.peekStack = () => "c1";
  const util = {
    thread: caller,
    target,
    startBranch(branch, stop) {
      util.branch = { branch, stop };
    },
  };

  const ext = env.instance;
  ext.add({ FUNC_NAME: "f" }, util);
  t.eq(ext.count({ FUNC_NAME: "f" }), 2, "add copies two top-level statements");
  ext.add({ FUNC_NAME: "f" }, util);
  t.eq(ext.count({ FUNC_NAME: "f" }), 4, "second add appends");
  t.ok(ext.functionList().split("\n").includes("f"), "function listed");
  ext.setDefaultRunMode({ FUNC_NAME: "f", MODE: "now" });
  ext.rmInDef({ FUNC_NAME: "f", N: 1 });
  t.eq(ext.count({ FUNC_NAME: "f" }), 3, "remove first copied statement");
  ext.rmRange({ FUNC_NAME: "f", A: 1, B: 2 });
  t.eq(ext.count({ FUNC_NAME: "f" }), 1, "remove range");
  ext.rm({ FUNC_NAME: "f", N: 1 });
  t.eq(ext.count({ FUNC_NAME: "f" }), 0, "remove last");
  ext.clear({ FUNC_NAME: "tmp" });

  // Add again and run. The built container should clone nested blocks and
  // remap input IDs.
  ext.add({ FUNC_NAME: "f" }, util);
  ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  t.eq(seenContainers.length, 1, "function container executed once");
  t.eq(sawLookup, true, "block lookups forwarded through container");
  cleanedLookup = target.blocks.getBlock === FakeBlocks.prototype.getBlock;
  t.eq(cleanedLookup, true, "target lookups restored after step");
  const container = seenContainers[0];
  t.eq(container.blocks.size, 3, "nested shadow blocks cloned into container");
  const builtBlocks = [...container.blocks.values()];
  const builtB1 = builtBlocks.find((block) => block.fields.NUM && block.fields.NUM[0] === "42");
  t.ok(builtB1, "block fields cloned");
  t.eq(builtB1.mutation.children[0].value, "x", "nested mutation cloned");
  const shadowId = builtB1.inputs.VALUE.shadow;
  t.eq(shadowId === "s1", false, "input shadow id remapped");
  const builtShadow = container.getBlock(shadowId);
  t.eq(builtShadow && builtShadow.fields.NUM[0], "7", "input shadow cloned");

  // Repeated run reuses the same container until the function changes.
  ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  t.eq(seenContainers.length, 3, "three runs total");
  t.eq(seenContainers[1] === seenContainers[0], true, "reuses built container on repeat");
  t.eq(seenContainers[2] === seenContainers[0], true, "reuses built container on third run");

  ext.add({ FUNC_NAME: "f" }, util);
  ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  t.eq(seenContainers[3] === seenContainers[0], false, "edited function rebuilds container");

  // runMany executes count times synchronously.
  const beforeMany = steps;
  ext.runMany({ FUNC_NAME: "f", COUNT: 3, RUN_MODE: "now" }, util);
  t.eq(steps - beforeMany, 3, "runMany runs three times");

  // allAtOnce branches into the substack.
  ext.allAtOnce({}, util);
  t.deepEq(util.branch, { branch: 1, stop: false }, "allAtOnce starts branch");

  // atEnd and queueFn are deferred until AFTER_EXECUTE.
  caller.blockContainer = { getBlock: (id) => (id === "c2" ? sourceBlocks.get("c2") : sourceBlocks.get(id) || null) };
  caller.peekStack = () => "c2";
  const beforeDeferred = steps;
  ext.atEnd({}, util);
  t.eq(steps, beforeDeferred, "atEnd waits for frame end");
  env.emit("AFTER_EXECUTE");
  t.eq(steps - beforeDeferred, 1, "atEnd runs at frame end");
  const anonContainer = seenContainers[seenContainers.length - 1];
  t.ok(
    [...anonContainer.blocks.values()].some((block) => block.fields.NUM && block.fields.NUM[0] === "9"),
    "anonymous container built",
  );

  const beforeQueue = steps;
  ext.queueFn({ FUNC_NAME: "f" }, util);
  t.eq(steps, beforeQueue, "queueFn waits for frame end");
  env.emit("AFTER_EXECUTE");
  t.eq(steps - beforeQueue, 1, "queueFn runs at frame end");

  // PROJECT_CHANGED invalidates anonymous snapshots.
  env.emit("PROJECT_CHANGED");
  const beforeChanged = steps;
  ext.atEnd({}, util);
  env.emit("AFTER_EXECUTE");
  t.eq(steps - beforeChanged, 1, "anonymous function runs after project change");

  ext.deleteFunction({ FUNC_NAME: "f" });
  t.eq(ext.functionList().includes("f"), false, "function deleted");
  ext.clearInDef({ FUNC_NAME: "f" });
  ext.deleteFunction({ FUNC_NAME: "tmp" });
  env.close();
});
