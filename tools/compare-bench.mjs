// Paired before/after benchmark for the repository-wide optimization work.
//
// It loads the current build and a baseline build in the same process and
// alternates samples, so CPU frequency or load drift affects both sides.
//
// Prepare a baseline worktree first (for example at 5104b15), symlink
// node_modules, copy tools/test-harness.mjs and tests/fake-indexeddb.mjs into
// it, and build the extensions there. Then run:
//   npm run bench:compare -- --baseline .bench-baseline
// Add --json for machine-readable output.
import fs from "node:fs";
import path from "node:path";
import nodeVm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  loadExtension as loadAfter,
  FakeDocument,
} from "./test-harness.mjs";
import {
  createFakeIndexedDB,
  FakeKeyRange,
} from "../tests/fake-indexeddb.mjs";

const argv = process.argv.slice(2);
const jsonMode = argv.includes("--json");
const argValue = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 && index + 1 < argv.length ? argv[index + 1] : "";
};
const currentRoot = fileURLToPath(new URL("..", import.meta.url));
const baselineRoot = path.resolve(argValue("--baseline") || ".bench-baseline");
const baselineHarnessUrl = pathToFileURL(
  path.join(baselineRoot, "tools/test-harness.mjs"),
).href;
const { loadExtension: loadBefore } = await import(baselineHarnessUrl);

const sink = { value: 0 };
const results = [];
const snapshotDiffs = [];
const minMs = 120;
const samples = 5;

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return 0;
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}
function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1),
  );
  return sorted[index];
}
function measureSync(fn, iterations) {
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) sink.value = fn();
  return performance.now() - start;
}
async function measureAsync(fn, iterations) {
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) sink.value = await fn();
  return performance.now() - start;
}
async function probe(fn) {
  const value = fn();
  const isAsync = Boolean(value && typeof value.then === "function");
  if (isAsync) await value;
  else sink.value = value;
  return isAsync;
}
async function calibrate(fn, isAsync) {
  const measure = (n) => (isAsync ? measureAsync(fn, n) : measureSync(fn, n));
  let iterations = 1;
  for (;;) {
    const elapsed = await measure(iterations);
    if (elapsed >= minMs || iterations >= 1 << 20) return iterations;
    iterations *= 2;
  }
}

async function paired(extension, name, afterFn, beforeFn, options = {}) {
  const isAsyncAfter = await probe(afterFn);
  const isAsyncBefore = await probe(beforeFn);
  if (isAsyncAfter !== isAsyncBefore) {
    throw new Error(`${extension}/${name}: sync/async mismatch`);
  }
  const isAsync = isAsyncAfter;
  const measure = (fn, n) => (isAsync ? measureAsync(fn, n) : measureSync(fn, n));
  const iterationsAfter =
    options.iterations ?? (await calibrate(afterFn, isAsync));
  const iterationsBefore =
    options.iterations ?? (await calibrate(beforeFn, isAsync));
  const opsAfter = [];
  const opsBefore = [];
  for (let sample = 0; sample < samples; sample += 1) {
    const order =
      sample % 2 === 0
        ? [
            ["after", afterFn, iterationsAfter, opsAfter],
            ["before", beforeFn, iterationsBefore, opsBefore],
          ]
        : [
            ["before", beforeFn, iterationsBefore, opsBefore],
            ["after", afterFn, iterationsAfter, opsAfter],
          ];
    for (const [, fn, iterations, target] of order) {
      const elapsed = await measure(fn, iterations);
      target.push(iterations / (Math.max(elapsed, 0.0001) / 1000));
    }
  }
  opsAfter.sort((a, b) => a - b);
  opsBefore.sort((a, b) => a - b);
  const medianAfter = percentile(opsAfter, 0.5);
  const medianBefore = percentile(opsBefore, 0.5);
  const row = {
    extension,
    name,
    beforeMedianOpsPerSec: round(medianBefore, medianBefore < 10 ? 3 : 1),
    afterMedianOpsPerSec: round(medianAfter, medianAfter < 10 ? 3 : 1),
    speedup: round(medianAfter / medianBefore, 2),
    beforeP05P95: [
      round(percentile(opsBefore, 0.05), 1),
      round(percentile(opsBefore, 0.95), 1),
    ],
    afterP05P95: [
      round(percentile(opsAfter, 0.05), 1),
      round(percentile(opsAfter, 0.95), 1),
    ],
    iterationsBefore,
    iterationsAfter,
    async: isAsync,
  };
  results.push(row);
  return row;
}

function snapshotCompare(extension, label, afterValue, beforeValue) {
  if (afterValue === beforeValue) return;
  snapshotDiffs.push({ extension, label, before: beforeValue, after: afterValue });
}

/* ---------------- MoreMaths ---------------- */
{
  const envA = await loadAfter("MoreMaths");
  const envB = await loadBefore("MoreMaths");
  const setup = (env) => {
    const ext = env.instance;
    const target = env.runtime.getTargetForStage();
    const util = { target, runtime: env.runtime };
    const values = [];
    for (let i = 0; i < 10000; i += 1) {
      values.push(1e9 + ((i * 2654435761) % 1000) / 100);
    }
    target.variables.benchStats = {
      id: "benchStats",
      name: "benchStats",
      type: "list",
      value: values,
    };
    return { ext, util };
  };
  const A = setup(envA);
  const B = setup(envB);
  const make = (side) => (opcode, args) => side.ext[opcode](args, side.util);
  const mmA = make(A);
  const mmB = make(B);

  snapshotCompare(
    "MoreMaths",
    "normalCdf(-8)",
    mmA("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
    mmB("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
  );
  snapshotCompare(
    "MoreMaths",
    "normalPdf(1,0,0)",
    String(mmA("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 0 })),
    String(mmB("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 0 })),
  );
  snapshotCompare(
    "MoreMaths",
    "varianceLargeOffset",
    mmA("listPopulationVariance", { LIST: "benchStats" }),
    mmB("listPopulationVariance", { LIST: "benchStats" }),
  );

  await paired("MoreMaths", "gammaFunction(5.5)", () => mmA("gammaFunction", { X: 5.5 }), () => mmB("gammaFunction", { X: 5.5 }));
  await paired("MoreMaths", "logGammaFunction(250.5)", () => mmA("logGammaFunction", { X: 250.5 }), () => mmB("logGammaFunction", { X: 250.5 }));
  await paired("MoreMaths", "normalCdf lower tail(-8)", () => mmA("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }), () => mmB("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }));
  await paired("MoreMaths", "normalQuantile(0.975)", () => mmA("normalQuantile", { PROBABILITY: 0.975, MEAN: 0, DEVIATION: 1 }), () => mmB("normalQuantile", { PROBABILITY: 0.975, MEAN: 0, DEVIATION: 1 }));
  await paired("MoreMaths", "normalPdf(1,0,1)", () => mmA("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 1 }), () => mmB("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 1 }));
  await paired("MoreMaths", "isPrime(9007199254740881)", () => mmA("isPrime", { N: 9007199254740881 }), () => mmB("isPrime", { N: 9007199254740881 }));
  await paired("MoreMaths", "numberToBase(36)", () => mmA("numberToBase", { N: 9876543210123, BASE: 36 }), () => mmB("numberToBase", { N: 9876543210123, BASE: 36 }));
  await paired("MoreMaths", "listPopulationVariance(10k, offset)", () => mmA("listPopulationVariance", { LIST: "benchStats" }), () => mmB("listPopulationVariance", { LIST: "benchStats" }));
  envA.close();
  envB.close();
}

/* ---------------- DriveVFS ---------------- */
{
  const envA = await loadAfter("DriveVFS");
  const envB = await loadBefore("DriveVFS");
  const seed = async (ext) => {
    await ext.make({ TYPE: "folder", PATH: "!/bench", NAME: "" });
    for (let folder = 0; folder < 100; folder += 1) {
      const dir = `!/bench/dir-${String(folder).padStart(3, "0")}`;
      await ext.make({ TYPE: "folder", PATH: dir, NAME: "" });
      for (let file = 0; file < 10; file += 1) {
        await ext.make({
          TYPE: "file",
          PATH: `${dir}/f-${String(file).padStart(2, "0")}.txt`,
          NAME: "",
        });
      }
    }
  };
  await Promise.all([seed(envA.instance), seed(envB.instance)]);
  const smallA = JSON.parse(await envA.instance.read({ FIELD: "children", PATH: "!/bench/dir-050" }));
  const smallB = JSON.parse(await envB.instance.read({ FIELD: "children", PATH: "!/bench/dir-050" }));
  snapshotCompare("DriveVFS", "smallChildren", smallA.length, smallB.length);
  await paired("DriveVFS", "exists(canonical)", () => envA.instance.exists({ PATH: "!/bench/dir-050/f-05.txt" }), () => envB.instance.exists({ PATH: "!/bench/dir-050/f-05.txt" }));
  await paired("DriveVFS", "read(children, 10 in 1100 nodes)", () => envA.instance.read({ FIELD: "children", PATH: "!/bench/dir-050" }), () => envB.instance.read({ FIELD: "children", PATH: "!/bench/dir-050" }));
  await paired("DriveVFS", "read(children, 100 folders)", () => envA.instance.read({ FIELD: "children", PATH: "!/bench" }), () => envB.instance.read({ FIELD: "children", PATH: "!/bench" }));
  await paired("DriveVFS", "read(name)", () => envA.instance.read({ FIELD: "name", PATH: "!/bench/dir-099/f-09.txt" }), () => envB.instance.read({ FIELD: "name", PATH: "!/bench/dir-099/f-09.txt" }));
  envA.close();
  envB.close();
}

/* ---------------- IndexedDB ---------------- */
{
  const setup = async (load) => {
    const fake = createFakeIndexedDB();
    const env = await load("IndexedDB", {
      globals: { indexedDB: fake, IDBKeyRange: FakeKeyRange },
    });
    const ext = env.instance;
    await ext.openDatabase({ NAME: "benchdb", VERSION: 1 });
    await ext.createStore({ STORE: "records", KEYPATH: "id", AUTOINC: "false" });
    await ext.createIndex({ INDEX: "byName", STORE: "records", KEYPATH: "name", UNIQUE: "false", MULTIENTRY: "false" });
    for (let i = 1; i <= 1000; i += 1) {
      await ext.putRecord({
        VALUE: JSON.stringify({
          id: i,
          name: `Name-${String(i).padStart(4, "0")}`,
          score: i % 100,
          tags: ["a", "b"],
          note: i % 100 === 0 ? "needle" : "hay",
        }),
        KEY: "",
        STORE: "records",
      });
    }
    return env;
  };
  const envA = await setup(loadAfter);
  const envB = await setup(loadBefore);
  const eqA = await envA.instance.searchField({ STORE: "records", FIELD: "name", MATCH: "equals", VALUE: "Name-0750" });
  const eqB = await envB.instance.searchField({ STORE: "records", FIELD: "name", MATCH: "equals", VALUE: "Name-0750" });
  snapshotCompare("IndexedDB", "equalsResult", eqA, eqB);
  await paired("IndexedDB", "searchField(index equals)", () => envA.instance.searchField({ STORE: "records", FIELD: "name", MATCH: "equals", VALUE: "Name-0750" }), () => envB.instance.searchField({ STORE: "records", FIELD: "name", MATCH: "equals", VALUE: "Name-0750" }));
  await paired("IndexedDB", "searchField(key greater-than)", () => envA.instance.searchField({ STORE: "records", FIELD: "id", MATCH: "greater-than", VALUE: "995" }), () => envB.instance.searchField({ STORE: "records", FIELD: "id", MATCH: "greater-than", VALUE: "995" }));
  await paired("IndexedDB", "searchStore(contains)", () => envA.instance.searchStore({ STORE: "records", TEXT: "needle" }), () => envB.instance.searchStore({ STORE: "records", TEXT: "needle" }));
  envA.close();
  envB.close();
}

/* ---------------- Fetch ---------------- */
{
  const enc = new TextEncoder();
  const bytes = enc.encode("benchmark body ".repeat(80));
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    url: "https://bench.test/body",
    redirected: false,
    type: "basic",
    headers: { "content-type": "text/plain", "x-bench": "1" },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  const envA = await loadAfter("Fetch", { fetch: fetchImpl });
  const envB = await loadBefore("Fetch", { fetch: fetchImpl });
  await paired("Fetch", "queryToJSON", () => envA.instance.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }), () => envB.instance.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }));
  await paired("Fetch", "headerOf", () => envA.instance.headerOf({ NAME: "content-type", HEADERS: "Content-Type: application/json\nX-Test: yes" }), () => envB.instance.headerOf({ NAME: "content-type", HEADERS: "Content-Type: application/json\nX-Test: yes" }));
  await paired("Fetch", "fetchText (1KB mock)", () => envA.instance.fetchText({ URL: "https://bench.test/body", FORMAT: "text" }), () => envB.instance.fetchText({ URL: "https://bench.test/body", FORMAT: "text" }));
  envA.close();
  envB.close();
}

/* ---------------- OptomisedBlocks ---------------- */
{
  const setup = (bundlePath) => {
    class FakeBlocks {
      constructor(rt, preview) {
        this.runtime = rt;
        this.preview = preview;
        this.blocks = new Map();
        this.scripts = [];
        this.cacheReset = 0;
      }
      createBlock(block) { this.blocks.set(block.id, block); }
      getBlock(id) { return this.blocks.get(id) || null; }
      getBranch() { return null; }
      getNextBlock(id) { const block = this.blocks.get(id); return block ? block.next : null; }
      getProcedureDefinition() { return null; }
      getProcedureParamNamesAndIds() { return []; }
      getProcedureParamNamesIdsAndDefaults() { return []; }
      getTopLevelScript() { return null; }
      _addScript(id) { this.scripts.push(id); }
      resetCache() { this.cacheReset += 1; }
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
      pushStack(id) { this.stack.push(id); this.stackFrames.push({ warpMode: false }); }
      peekStackFrame() { if (!this.stackFrames.length) this.stackFrames.push({ warpMode: false }); return this.stackFrames[this.stackFrames.length - 1]; }
      peekStack() { return this.stack[this.stack.length - 1]; }
    }
    let instance = null;
    const runtime = {
      targets: [],
      stageWidth: 480,
      stageHeight: 360,
      sequencer: {
        stepThread(thread) { thread.status = 4; },
      },
      on() {},
      off() {},
      threads: [],
      compilerOptions: { enabled: false },
      getTargetForStage() { return this.targets.find((t) => t.isStage) || null; },
    };
    const Scratch = {
      Cast: {
        toNumber(v) { const n = Number(v); return Number.isNaN(n) ? 0 : n; },
        toString(v) { return v === null || v === undefined ? "" : String(v); },
        toBoolean(v) { return Boolean(v); },
      },
      extensions: { unsandboxed: true, register(ext) { instance = ext; } },
      vm: { runtime, editingTarget: null, extensionManager: { refreshBlocks() {} } },
      fetch: async () => ({ ok: false, status: 0 }),
    };
    globalThis.Scratch = Scratch;
    nodeVm.runInThisContext(fs.readFileSync(bundlePath, "utf8"), { filename: bundlePath });
    if (!instance) throw new Error("OptomisedBlocks did not register");
    const sourceBlocks = new Map();
    const makeBlock = (id, fields = {}, inputs = {}, next = null, parent = null, shadow = false) => ({
      id, fields, inputs, next, parent, shadow,
      mutation: { tagName: "mutation", children: [{ value: "x" }] },
    });
    sourceBlocks.set("c1", { id: "c1", fields: { FUNC_NAME: ["f", null] }, inputs: { SUBSTACK: { block: "b1" } }, next: null, parent: null, shadow: false, mutation: null });
    const statementCount = 20;
    for (let i = 1; i <= statementCount; i += 1) {
      const id = `b${i}`;
      sourceBlocks.set(id, makeBlock(id, { NUM: [String(i), null] }, { VALUE: { shadow: `s${i}` } }, i < statementCount ? `b${i + 1}` : null, "c1"));
      sourceBlocks.set(`s${i}`, makeBlock(`s${i}`, { NUM: [String(i * 7), null] }, {}, null, id, true));
    }
    const source = {
      getBlock(id) { return sourceBlocks.get(id) || null; },
    };
    const target = { id: "sprite", isStage: false, isOriginal: true, sprite: { name: "Sprite1" }, blocks: new FakeBlocks(runtime, false) };
    runtime.targets.push(target);
    const caller = new FakeThread("caller");
    caller.blockContainer = source;
    caller.peekStack = () => "c1";
    const util = { thread: caller, target, startBranch() {} };
    const ext = instance;
    ext.add({ FUNC_NAME: "f" }, util);
    ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
    return { ext, util };
  };
  // Load in the host realm, like an unsandboxed browser extension, so plain
  // object cloning is not distorted by a separate Node vm context.
  const A = setup(path.join(currentRoot, "OptomisedBlocks/dist/extension.js"));
  const B = setup(path.join(baselineRoot, "OptomisedBlocks/dist/extension.js"));
  await paired("OptomisedBlocks", "run (cached container)", () => A.ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, A.util), () => B.ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, B.util));
  await paired("OptomisedBlocks", "build+run (20-block clone)", () => {
    A.ext.clear({ FUNC_NAME: "f" });
    A.ext.add({ FUNC_NAME: "f" }, A.util);
    A.ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, A.util);
  }, () => {
    B.ext.clear({ FUNC_NAME: "f" });
    B.ext.add({ FUNC_NAME: "f" }, B.util);
    B.ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, B.util);
  });
}

/* ---------------- BrowserData ---------------- */
{
  const setup = async (load) => {
    const mediaCalls = new Map();
    const battery = { level: 0.8, charging: true, chargingTime: 120, dischargingTime: 0 };
    const navigator = {
      language: "en-GB", languages: ["en-GB", "en"], platform: "Linux",
      userAgent: "test-agent", hardwareConcurrency: 8, deviceMemory: 4,
      maxTouchPoints: 1, onLine: true,
      connection: { effectiveType: "4g", downlink: 10, rtt: 50, saveData: false },
      getBattery: () => Promise.resolve(battery),
    };
    const matchMedia = (query) => {
      mediaCalls.set(query, (mediaCalls.get(query) || 0) + 1);
      return { matches: query.includes("dark") || query.includes("coarse") };
    };
    const env = await load("BrowserData", {
      globals: {
        innerWidth: 1024, innerHeight: 768, outerWidth: 1100, outerHeight: 800,
        devicePixelRatio: 2,
        screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 860, colorDepth: 24, orientation: { type: "landscape-primary" } },
        navigator,
        Intl: { DateTimeFormat: class { resolvedOptions() { return { timeZone: "Test/Zone" }; } } },
        matchMedia,
        performance: { now: () => 123.4 },
        visualViewport: { width: 1000, height: 700 },
      },
    });
    await env.instance.batteryNumber({ PROPERTY: "level" });
    return { env, ext: env.instance, mediaCalls };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("BrowserData", "windowMetric", () => A.ext.windowMetric({ METRIC: "innerWidth" }), () => B.ext.windowMetric({ METRIC: "innerWidth" }));
  await paired("BrowserData", "isDarkMode", () => A.ext.isDarkMode(), () => B.ext.isDarkMode());
  await paired("BrowserData", "timeZone", () => A.ext.timeZone(), () => B.ext.timeZone());
  await paired("BrowserData", "batteryNumber (cached promise)", () => A.ext.batteryNumber({ PROPERTY: "level" }), () => B.ext.batteryNumber({ PROPERTY: "level" }));
  snapshotCompare("BrowserData", "matchMediaCallsForDark", A.mediaCalls.get("(prefers-color-scheme: dark)") || 0, B.mediaCalls.get("(prefers-color-scheme: dark)") || 0);
  A.env.close();
  B.env.close();
}

/* ---------------- PenTablet ---------------- */
{
  const setup = async (load) => {
    const sockets = [];
    class FakeSocket {
      constructor(url) { this.url = url; this.readyState = 0; this.closed = false; sockets.push(this); }
      close() { this.closed = true; this.readyState = 3; if (this.onclose) this.onclose({}); }
      open() { this.readyState = 1; if (this.onopen) this.onopen({}); }
      message(data) { if (this.onmessage) this.onmessage({ data: JSON.stringify(data) }); }
    }
    const env = await load("PenTablet", {
      globals: { WebSocket: FakeSocket },
      fetch: async () => ({ ok: true, status: 200, async json() { return { pointer_mode: "pen", pressure: true, seq: 9 }; } }),
    });
    env.runtime.startHats = () => {};
    const ext = env.instance;
    ext.connect({ URL: "ws://127.0.0.1:9999/ws" });
    sockets[0].open();
    sockets[0].message({ type: "hello", pointer_mode: "pen", pressure: true, seq: 5 });
    let sequence = 100;
    const sendPointer = () => sockets[0].message({ type: "pointer", kind: "move", x: 0.5, y: 0.5, pressure: 0.5, tool: "pen", seq: (sequence += 1) });
    sendPointer();
    return { env, ext, sendPointer };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("PenTablet", "pointer event", () => { A.sendPointer(); return A.ext.stageX(); }, () => { B.sendPointer(); return B.ext.stageX(); });
  await paired("PenTablet", "stageX", () => A.ext.stageX(), () => B.ext.stageX());
  A.env.close();
  B.env.close();
}

/* ---------------- SandUI ---------------- */
{
  const setup = async (load) => {
    const env = await load("SandUI");
    const ext = env.instance;
    const overlay = env.dom.getElementById("__ui_extension_overlay__");
    ext.addUI({ TYPE: "label", ID: "lbl", X: 1, Y: 2, W: 100, H: 20, TEXT: "hello", COLOR: "#ff0000" });
    ext.addUI({ TYPE: "terminal", ID: "term", X: 0, Y: 100, W: 300, H: 150, TEXT: "", COLOR: "#ffffff" });
    ext.setTerminalMode({ ID: "term", MODE: "plain" });
    for (let i = 0; i < 500; i += 1) ext.appendUI({ ID: "term", TEXT: `line ${i}` });
    return { env, ext, overlay };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("SandUI", "setUIText", () => A.ext.setUIText({ ID: "lbl", TEXT: "updated" }), () => B.ext.setUIText({ ID: "lbl", TEXT: "updated" }));
  await paired("SandUI", "stageSize", () => A.ext.stageSize({ DIM: "width" }), () => B.ext.stageSize({ DIM: "width" }));
  await paired("SandUI", "appendUI(terminal, capped 500)", () => A.ext.appendUI({ ID: "term", TEXT: "bench line" }), () => B.ext.appendUI({ ID: "term", TEXT: "bench line" }), { iterations: 2000 });
  A.env.close();
  B.env.close();
}

/* ---------------- TerminalBridge ---------------- */
{
  const setup = async (load) => {
    let mode = "ok";
    const fetchMock = async () => {
      if (mode === "error") return { ok: false, status: 500, text: async () => JSON.stringify({ error: "boom" }) };
      return { ok: true, status: 200, text: async () => JSON.stringify({ stdout: "hello\n", stderr: "", returncode: 0 }) };
    };
    const env = await load("TerminalBridge", { fetch: fetchMock });
    env.sandbox.Scratch.fetch = fetchMock;
    const ext = env.instance;
    ext.setBridgeUrlBlock({ URL: "http://127.0.0.1:9999/run" });
    ext.setBridgePasswordBlock({ PASSWORD: "bench-password" });
    return { env, ext, setMode: (next) => { mode = next; } };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("TerminalBridge", "runCommand(ok mock)", () => A.ext.runCommand({ CMD: "echo hello" }), () => B.ext.runCommand({ CMD: "echo hello" }));
  A.setMode("error");
  B.setMode("error");
  await paired("TerminalBridge", "runCommand(http 500 mock)", () => A.ext.runCommand({ CMD: "fail" }), () => B.ext.runCommand({ CMD: "fail" }));
  A.env.close();
  B.env.close();
}

/* ---------------- UnkernelLinux ---------------- */
if (process.execArgv.includes("--experimental-vm-modules")) {
  const makeKernel = () => {
    const sdk = {
      opfsBlocker: () => "benchmark harness",
      createKernel: async (options) => {
        const width = options.display.width;
        const height = options.display.height;
        const data = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < data.length; i += 1) data[i] = i & 255;
        return {
          frame() { return { width, height, data }; },
          async exec() { return { stdout: "", stderr: "", exitCode: 0 }; },
          async spawn() { return { async write() {}, kill() {}, close: async () => {}, resize() {} }; },
          async stop() {},
          resize() {},
          write() {},
        };
      },
    };
    return sdk;
  };
  const setup = async (load) => {
    const env = await load("UnkernelLinux", { syntheticModules: { "*": makeKernel() } });
    await env.instance.bootLinux({ MEM: 512, W: 640, H: 480, DISTRO: "alpine" });
    return { env, ext: env.instance };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("UnkernelLinux", "linuxImage(json, 640x480)", () => A.ext.linuxImage({ TYPE: "json" }), () => B.ext.linuxImage({ TYPE: "json" }));
  const compactA = A.ext.linuxImage({ TYPE: "rgba-base64" });
  const compactB = B.ext.linuxImage({ TYPE: "rgba-base64" });
  snapshotCompare("UnkernelLinux", "jsonBytes", A.ext.linuxImage({ TYPE: "json" }).length, B.ext.linuxImage({ TYPE: "json" }).length);
  snapshotDiffs.push({
    extension: "UnkernelLinux",
    label: "compact rgba-base64 bytes",
    before: compactB.startsWith("{") ? compactB.length : "unsupported",
    after: compactA.startsWith("{") ? compactA.length : "unsupported",
  });
  await A.ext.stopLinux();
  await B.ext.stopLinux();
  A.env.close();
  B.env.close();
} else {
  results.push({
    extension: "UnkernelLinux",
    name: "linuxImage benchmarks skipped (need --experimental-vm-modules)",
  });
}

/* ---------------- VMTools ---------------- */
{
  const setup = async (load) => {
    const env = await load("VMTools", { globals: { innerWidth: 640, innerHeight: 360 } });
    const canvas = env.renderer.canvas;
    canvas.width = 640;
    canvas.height = 360;
    const pixels = new Uint8ClampedArray(640 * 360 * 4);
    for (let i = 0; i < pixels.length; i += 1) pixels[i] = i & 255;
    const imageData = { width: 640, height: 360, data: pixels };
    canvas._ctx.getImageData = () => imageData;
    return { env, tools: env.sandbox.__VM_TOOLS__ };
  };
  const A = await setup(loadAfter);
  const B = await setup(loadBefore);
  await paired("VMTools", "captureCanvas(json, 640x360)", () => A.tools.captureCanvas("json"), () => B.tools.captureCanvas("json"));
  await paired("VMTools", "captureCanvas(png, 640x360)", () => A.tools.captureCanvas("png"), () => B.tools.captureCanvas("png"));
  const jsonA = A.tools.captureCanvas("json");
  const jsonB = B.tools.captureCanvas("json");
  const compactA = A.tools.captureCanvas("rgba-base64");
  const compactB = B.tools.captureCanvas("rgba-base64");
  snapshotCompare("VMTools", "jsonBytes", JSON.stringify(jsonA).length, JSON.stringify(jsonB).length);
  snapshotDiffs.push({
    extension: "VMTools",
    label: "compact rgba-base64 bytes",
    before: compactB && typeof compactB === "object" ? JSON.stringify(compactB).length : "unsupported",
    after: compactA && typeof compactA === "object" ? JSON.stringify(compactA).length : "unsupported",
  });
  A.env.close();
  B.env.close();
}

if (jsonMode) {
  process.stdout.write(
    `${JSON.stringify({ results, snapshotDiffs }, null, 2)}\n`,
  );
} else {
  console.log(
    "Paired benchmark (same process, alternating samples)",
  );
  console.log(
    "Extension".padEnd(16),
    "Benchmark".padEnd(36),
    "before ops/s".padEnd(14),
    "after ops/s".padEnd(14),
    "speedup",
  );
  for (const row of results) {
    if (row.beforeMedianOpsPerSec === undefined) {
      console.log(row.extension.padEnd(16), row.name);
      continue;
    }
    console.log(
      row.extension.padEnd(16),
      row.name.padEnd(36),
      String(row.beforeMedianOpsPerSec).padEnd(14),
      String(row.afterMedianOpsPerSec).padEnd(14),
      `x${row.speedup.toFixed(2)}`,
    );
  }
  console.log("");
  console.log("Changed outputs / accuracy snapshots:");
  for (const diff of snapshotDiffs) {
    console.log(
      `  ${diff.extension} ${diff.label}: ${JSON.stringify(diff.before)} -> ${JSON.stringify(diff.after)}`,
    );
  }
}
process.exit(0);
