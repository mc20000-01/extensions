// Reproducible microbenchmarks and correctness snapshots for every extension.
//
// Run after building: npm run bench
// Machine-readable output: npm run bench -- --json [--label before|after]
import fs from "node:fs";
import os from "node:os";
import nodeVm from "node:vm";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadExtension } from "./test-harness.mjs";
import {
  createFakeIndexedDB,
  FakeKeyRange,
} from "../tests/fake-indexeddb.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const argv = process.argv.slice(2);
const jsonMode = argv.includes("--json");
const argValue = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 && index + 1 < argv.length ? argv[index + 1] : "";
};
const label = argValue("--label") || process.env.BENCH_LABEL || "current";
const defaultMinMs = 150;
const defaultWarmupMs = 50;
const defaultSamples = 7;

const sink = { value: 0 };
const results = [];
const snapshots = {};
const frameMemory = {};
const notes = [];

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

function gitCommit() {
  try {
    return execSync("git rev-parse --short HEAD", {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

// Sync benchmarks use a tight loop so microtask overhead does not dominate.
// Async benchmarks await every result so network/storage work is fully measured.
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

async function bench(extension, name, fn, options = {}) {
  const minMs = options.minMs ?? defaultMinMs;
  const warmupMs = options.warmupMs ?? defaultWarmupMs;
  const samples = options.samples ?? defaultSamples;
  const maxIterations = options.maxIterations ?? 1 << 20;
  const probe = fn();
  const isAsync = Boolean(probe && typeof probe.then === "function");
  if (isAsync) await probe;
  else sink.value = probe;
  const measure = (iterations) =>
    isAsync ? measureAsync(fn, iterations) : measureSync(fn, iterations);

  // JIT warm-up runs at least five calls and until the warm-up window ends.
  let warmupIterations = 0;
  const warmupStart = performance.now();
  if (isAsync) {
    while (
      warmupIterations < 5 ||
      performance.now() - warmupStart < warmupMs
    ) {
      sink.value = await fn();
      warmupIterations += 1;
      if (warmupIterations >= 5000) break;
    }
  } else {
    while (
      warmupIterations < 5 ||
      performance.now() - warmupStart < warmupMs
    ) {
      sink.value = fn();
      warmupIterations += 1;
      if (warmupIterations >= 500000) break;
    }
  }

  // Calibrate the iteration count so each sample runs for at least minMs.
  let iterations = 1;
  let calibrationElapsed = 0;
  for (;;) {
    calibrationElapsed = await measure(iterations);
    if (calibrationElapsed >= minMs || iterations >= maxIterations) break;
    iterations = Math.min(maxIterations, iterations * 2);
  }

  const opsSamples = [];
  for (let sample = 0; sample < samples; sample += 1) {
    const elapsedMs = await measure(iterations);
    const seconds = Math.max(elapsedMs, 0.0001) / 1000;
    opsSamples.push(iterations / seconds);
  }
  opsSamples.sort((a, b) => a - b);
  const medianOps = percentile(opsSamples, 0.5);
  const p05Ops = percentile(opsSamples, 0.05);
  const p95Ops = percentile(opsSamples, 0.95);
  const medianMs = medianOps > 0 ? 1000 / medianOps : 0;
  const row = {
    extension,
    name,
    medianOpsPerSec: round(medianOps, medianOps < 10 ? 3 : 1),
    p05OpsPerSec: round(p05Ops, p05Ops < 10 ? 3 : 1),
    p95OpsPerSec: round(p95Ops, p95Ops < 10 ? 3 : 1),
    medianMsPerOp: round(medianMs, medianMs < 1 ? 4 : 2),
    spreadPct: round(
      medianOps > 0 ? ((p95Ops - p05Ops) / medianOps) * 100 : 0,
      1,
    ),
    iterations,
    samples,
    warmupIterations,
    minMs,
    async: isAsync,
  };
  results.push(row);
  return row;
}

// Time one operation per sample when each iteration needs a large fresh
// fixture. Preparation is done before the timer and repeated for each sample.
async function benchPrepared(extension, name, prepare, fn, options = {}) {
  const samples = options.samples ?? 3;
  const warmup = options.warmup ?? 1;
  let last;
  for (let i = 0; i < warmup; i += 1) {
    const context = await prepare();
    last = fn(context);
    if (last && typeof last.then === "function") last = await last;
    sink.value = last;
  }
  const msSamples = [];
  for (let sample = 0; sample < samples; sample += 1) {
    const context = await prepare();
    const start = performance.now();
    last = fn(context);
    if (last && typeof last.then === "function") last = await last;
    const elapsed = Math.max(performance.now() - start, 0.0001);
    sink.value = last;
    msSamples.push(elapsed);
  }
  msSamples.sort((a, b) => a - b);
  const medianMs = percentile(msSamples, 0.5);
  const p05Ms = percentile(msSamples, 0.05);
  const p95Ms = percentile(msSamples, 0.95);
  const medianOps = 1000 / Math.max(medianMs, 0.0001);
  const p05Ops = 1000 / Math.max(p95Ms, 0.0001);
  const p95Ops = 1000 / Math.max(p05Ms, 0.0001);
  const row = {
    extension,
    name,
    medianOpsPerSec: round(medianOps, medianOps < 10 ? 3 : 1),
    p05OpsPerSec: round(p05Ops, p05Ops < 10 ? 3 : 1),
    p95OpsPerSec: round(p95Ops, p95Ops < 10 ? 3 : 1),
    medianMsPerOp: round(medianMs, medianMs < 1 ? 4 : 2),
    spreadPct: round(
      medianMs > 0 ? ((p95Ms - p05Ms) / medianMs) * 100 : 0,
      1,
    ),
    iterations: 1,
    samples,
    warmupIterations: warmup,
    minMs: 0,
    async: true,
    prepared: true,
  };
  results.push(row);
  return row;
}

// Measure one capture's retained heap growth and process maxRSS increase.
// maxRSS is a high-water mark, so run probes in increasing resolution order.
function probeFrameMemory(key, fn) {
  if (typeof global.gc === "function") global.gc();
  const before = process.memoryUsage();
  let result = fn();
  const after = process.memoryUsage();
  let outputUnits = 0;
  if (typeof result === "string") outputUnits = result.length;
  else if (result && typeof result === "object") {
    if (typeof result.data === "string") outputUnits = result.data.length;
    else if (Array.isArray(result.data)) outputUnits = result.data.length;
  }
  frameMemory[key] = {
    outputUnits,
    heapDeltaMB: round((after.heapUsed - before.heapUsed) / 1048576, 1),
    rssDeltaMB: round((after.rss - before.rss) / 1048576, 1),
    arrayBufferDeltaMB: round(
      (after.arrayBuffers - before.arrayBuffers) / 1048576,
      1,
    ),
  };
  result = null;
}

function formatOps(ops) {
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M`;
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k`;
  if (ops >= 1) return ops.toFixed(1);
  return ops.toFixed(3);
}

/* ---------------- MoreMaths ---------------- */
{
  const env = await loadExtension("MoreMaths");
  const ext = env.instance;
  const target = env.runtime.getTargetForStage();
  const util = { target, runtime: env.runtime };
  const benchStats = [];
  for (let i = 0; i < 10000; i += 1) {
    benchStats.push(1e9 + ((i * 2654435761) % 1000) / 100);
  }
  target.variables.benchStats = {
    id: "benchStats",
    name: "benchStats",
    type: "list",
    value: benchStats,
  };
  const mm = (opcode, args) => ext[opcode](args, util);

  snapshots.MoreMaths = {
    gammaHalf: mm("gammaFunction", { X: 0.5 }),
    normalLowerTail: mm("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
    normalUpperTail: mm("normalCdf", { VALUE: 8, MEAN: 0, DEVIATION: 1 }),
    normalQuantileTail: mm("normalQuantile", {
      PROBABILITY: 1e-12,
      MEAN: 0,
      DEVIATION: 1,
    }),
    zeroDeviationPdf: Number.isNaN(
      mm("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 0 }),
    )
      ? "NaN"
      : "not-NaN",
    varianceLargeOffset: mm("listPopulationVariance", { LIST: "benchStats" }),
  };

  await bench("MoreMaths", "gammaFunction(5.5)", () =>
    mm("gammaFunction", { X: 5.5 }),
  );
  await bench("MoreMaths", "logGammaFunction(250.5)", () =>
    mm("logGammaFunction", { X: 250.5 }),
  );
  await bench("MoreMaths", "normalCdf lower tail(-8)", () =>
    mm("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
  );
  await bench("MoreMaths", "normalQuantile(0.975)", () =>
    mm("normalQuantile", { PROBABILITY: 0.975, MEAN: 0, DEVIATION: 1 }),
  );
  await bench("MoreMaths", "normalPdf(1, 0, 1)", () =>
    mm("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 1 }),
  );
  await bench("MoreMaths", "isPrime(9007199254740881)", () =>
    mm("isPrime", { N: 9007199254740881 }),
  );
  await bench("MoreMaths", "mobius(9436560)", () =>
    mm("mobius", { N: 9436560 }),
  );
  await bench("MoreMaths", "numberToBase(36)", () =>
    mm("numberToBase", { N: 9876543210123, BASE: 36 }),
  );
  await bench("MoreMaths", "listPopulationVariance(10k, offset)", () =>
    mm("listPopulationVariance", { LIST: "benchStats" }),
  );
  env.close();
}

/* ---------------- AdvancedTimers ---------------- */
{
  const env = await loadExtension("AdvancedTimers");
  const ext = env.instance;
  ext.start({ NAME: "bench" });
  ext.start({ NAME: "other" });
  snapshots.AdvancedTimers = {
    formatMs: ext.formatTime({ VALUE: 1, UNIT: "ms" }),
    formatMicro: ext.formatTime({ VALUE: 1, UNIT: "µs" }),
  };
  await bench("AdvancedTimers", "elapsed(ms)", () =>
    ext.elapsed({ NAME: "bench", UNIT: "ms" }),
  );
  await bench("AdvancedTimers", "elapsed(µs)", () =>
    ext.elapsed({ NAME: "bench", UNIT: "µs" }),
  );
  await bench("AdvancedTimers", "nowIn(ms)", () =>
    ext.nowIn({ UNIT: "ms" }),
  );
  await bench("AdvancedTimers", "formatTime(ms)", () =>
    ext.formatTime({ VALUE: 1.2345, UNIT: "ms" }),
  );
  await bench("AdvancedTimers", "last(missing)", () =>
    ext.last({ NAME: "missing", UNIT: "µs" }),
  );
  env.close();
}

/* ---------------- AsmBlocks ---------------- */
{
  const WASM_BYTES = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7c,
    0x03, 0x02, 0x01, 0x00,
    0x07, 0x08, 0x01, 0x04, 0x6d, 0x61, 0x69, 0x6e, 0x00, 0x00,
    0x0a, 0x0d, 0x01, 0x0b, 0x00, 0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x45, 0x40, 0x0b,
  ];
  const env = await loadExtension("AsmBlocks", {
    globals: { WebAssembly },
  });
  const ext = env.instance;
  ext.defineWasm({
    NAME: "answer",
    IN_VARS: "",
    OUT_VARS: "",
    IN_LISTS: "",
    OUT_LISTS: "",
  });
  ext.wasmCode({ CODE: JSON.stringify(WASM_BYTES) });
  await ext.endWasm();
  snapshots.AsmBlocks = {
    error: ext.lastAsmError(),
    value: JSON.parse(ext.callWasmValue({ NAME: "answer", IN_VARS: "", IN_LISTS: "" })).returnValue,
  };
  await bench("AsmBlocks", "callWasmValue(42)", () =>
    ext.callWasmValue({ NAME: "answer", IN_VARS: "", IN_LISTS: "" }),
  );
  await bench("AsmBlocks", "listWasmFunctions", () =>
    ext.listWasmFunctions(),
  );
  await bench("AsmBlocks", "hasWasmFunction", () =>
    ext.hasWasmFunction({ NAME: "answer" }),
  );
  env.close();
}

/* ---------------- Assets ---------------- */
{
  const env = await loadExtension("Assets");
  const runtime = env.runtime;
  const vm = env.vm;
  const hero = {
    id: "hero",
    drawableID: 1,
    isStage: false,
    isOriginal: true,
    sprite: {
      name: "Hero",
      costumes: [
        { name: "costume1", asset: { data: null } },
        { name: "costume2", asset: { data: null } },
      ],
      sounds: [{ name: "pop", asset: { data: null } }],
      clones: [],
    },
    getCostumeIndexByName(name) {
      return this.sprite.costumes.findIndex((costume) => costume.name === name);
    },
    renameCostume(index, name) {
      this.sprite.costumes[index].name = name;
    },
    deleteCostume(index) {
      this.sprite.costumes.splice(index, 1);
    },
    renameSound(index, name) {
      this.sprite.sounds[index].name = name;
    },
    deleteSound(index) {
      this.sprite.sounds.splice(index, 1);
    },
  };
  runtime.targets.push(hero);
  vm.editingTarget = hero;
  vm.extensionManager._loadedExtensions = new Map([
    ["fetch", {}],
    ["assets", {}],
  ]);
  vm.toJSON = () =>
    JSON.stringify({
      targets: [
        { name: "Stage" },
        { name: "Hero", variables: { score: 7 } },
      ],
    });
  const util = { target: hero };
  snapshots.Assets = {
    sprites: JSON.parse(env.instance.allSprites()),
    costumes: JSON.parse(env.instance.allCostumes({}, util)),
    score: env.instance.projectJSONAt({
      PATH: "targets[1].variables.score",
    }),
  };
  await bench("Assets", "allSprites", () => env.instance.allSprites());
  await bench("Assets", "allCostumes", () =>
    env.instance.allCostumes({}, util),
  );
  await bench("Assets", "projectJSONAt", () =>
    env.instance.projectJSONAt({
      PATH: "targets[1].variables.score",
    }),
  );
  env.close();
}

/* ---------------- BrowserData ---------------- */
{
  const battery = {
    level: 0.8,
    charging: true,
    chargingTime: 120,
    dischargingTime: 0,
  };
  const navigator = {
    language: "en-GB",
    languages: ["en-GB", "en"],
    platform: "Linux",
    userAgent: "test-agent",
    hardwareConcurrency: 8,
    deviceMemory: 4,
    maxTouchPoints: 1,
    onLine: true,
    connection: {
      effectiveType: "4g",
      downlink: 10,
      rtt: 50,
      saveData: false,
    },
    getBattery: () => Promise.resolve(battery),
  };
  const env = await loadExtension("BrowserData", {
    globals: {
      innerWidth: 1024,
      innerHeight: 768,
      outerWidth: 1100,
      outerHeight: 800,
      devicePixelRatio: 2,
      screen: {
        width: 1440,
        height: 900,
        availWidth: 1440,
        availHeight: 860,
        colorDepth: 24,
        orientation: { type: "landscape-primary" },
      },
      navigator,
      Intl: {
        DateTimeFormat: class {
          resolvedOptions() {
            return { timeZone: "Test/Zone" };
          }
        },
      },
      matchMedia: (query) => ({
        matches: query.includes("dark") || query.includes("coarse"),
      }),
      performance: { now: () => 123.4 },
      visualViewport: { width: 1000, height: 700 },
    },
  });
  const ext = env.instance;
  await ext.batteryNumber({ PROPERTY: "level" });
  snapshots.BrowserData = {
    width: ext.windowMetric({ METRIC: "innerWidth" }),
    timeZone: ext.timeZone(),
    dark: ext.isDarkMode(),
    battery: await ext.batteryNumber({ PROPERTY: "level" }),
  };
  await bench("BrowserData", "windowMetric", () =>
    ext.windowMetric({ METRIC: "innerWidth" }),
  );
  await bench("BrowserData", "navigatorNumber", () =>
    ext.navigatorNumber({ PROPERTY: "hardwareConcurrency" }),
  );
  await bench("BrowserData", "isDarkMode (cached media query)", () =>
    ext.isDarkMode(),
  );
  await bench("BrowserData", "timeZone (cached Intl)", () =>
    ext.timeZone(),
  );
  await bench("BrowserData", "batteryNumber (cached promise)", () =>
    ext.batteryNumber({ PROPERTY: "level" }),
  );
  env.close();
}

/* ---------------- CommentBlocks ---------------- */
{
  const env = await loadExtension("CommentBlocks");
  const ext = env.instance;
  snapshots.CommentBlocks = {
    pass: ext.commentReporter({ COMMENT: "note", PASS: "value" }),
    cblock: ext.commentCblock({ COMMENT: "note", RUN: "true" }),
  };
  await bench("CommentBlocks", "commentReporter", () =>
    ext.commentReporter({ COMMENT: "note", PASS: "value" }),
  );
  await bench("CommentBlocks", "commentCblock", () =>
    ext.commentCblock({ COMMENT: "note", RUN: true }),
  );
  env.close();
}

/* ---------------- DriveVFS ---------------- */
{
  const env = await loadExtension("DriveVFS");
  const ext = env.instance;
  // 100 folders x 10 files (1,100 nodes) so a small folder listing exercises
  // the parent-to-children index instead of iterating every node in the drive.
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
  const smallChildren = JSON.parse(
    await ext.read({ FIELD: "children", PATH: "!/bench/dir-050" }),
  );
  const rootChildren = JSON.parse(
    await ext.read({ FIELD: "children", PATH: "!/bench" }),
  );
  snapshots.DriveVFS = {
    nodes: 1101,
    smallChildren: smallChildren.length,
    rootChildren: rootChildren.length,
    canonical: ext.exists({ PATH: "!/bench/dir-050/f-05.txt" }),
    normalized: ext.exists({
      PATH: "!/bench/./x/../dir-050/f-05.txt",
    }),
  };
  await bench("DriveVFS", "exists(canonical)", () =>
    ext.exists({ PATH: "!/bench/dir-050/f-05.txt" }),
  );
  await bench("DriveVFS", "exists(normalized)", () =>
    ext.exists({ PATH: "!/bench/./x/../dir-050/f-05.txt" }),
  );
  await bench("DriveVFS", "read(children, 10 in 1100 nodes)", () =>
    ext.read({ FIELD: "children", PATH: "!/bench/dir-050" }),
  );
  await bench("DriveVFS", "read(children, 100 folders)", () =>
    ext.read({ FIELD: "children", PATH: "!/bench" }),
  );
  await bench("DriveVFS", "read(name)", () =>
    ext.read({ FIELD: "name", PATH: "!/bench/dir-099/f-09.txt" }),
  );

  // Delete and encrypt subtree scaling. Preparation is outside the timer.
  let deleteSerial = 0;
  let lockSerial = 0;
  const prepareTree = async (path, size) => {
    await ext.make({ TYPE: "folder", PATH: path, NAME: "" });
    for (let i = 0; i < size; i += 1) {
      await ext.make({
        TYPE: "file",
        PATH: `${path}/f-${String(i).padStart(5, "0")}.txt`,
        NAME: "",
      });
    }
    return path;
  };
  for (const size of [100, 1000, 10000]) {
    deleteSerial += 1;
    const deleteRoot = `!/del-${size}-${deleteSerial}`;
    await benchPrepared(
      "DriveVFS",
      `delete subtree (${size} nodes)`,
      () => prepareTree(`${deleteRoot}-${(deleteSerial += 1)}`, size),
      (path) => ext.remove({ PATH: path }),
    );
    lockSerial += 1;
    const lockBase = `!/lock-${size}-${lockSerial}`;
    await benchPrepared(
      "DriveVFS",
      `encrypt subtree (${size} nodes)`,
      () => prepareTree(`${lockBase}-${(lockSerial += 1)}`, size),
      (path) =>
        ext.lock({ PATH: path, MODE: "full", PASSWORD: "bench-password" }),
    );
  }
  env.close();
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
    headers: {
      "content-type": "text/plain",
      "x-bench": "1",
    },
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  const env = await loadExtension("Fetch", { fetch: fetchImpl });
  const ext = env.instance;
  snapshots.Fetch = {
    query: ext.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }),
    base64: ext.base64Encode({ TEXT: "hello world" }),
    header: ext.headerOf({
      NAME: "content-type",
      HEADERS: "Content-Type: application/json\nX-Test: yes",
    }),
  };
  await bench("Fetch", "queryToJSON", () =>
    ext.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }),
  );
  await bench("Fetch", "base64Encode(43B)", () =>
    ext.base64Encode({ TEXT: "The quick brown fox jumps over the lazy dog" }),
  );
  await bench("Fetch", "headerOf", () =>
    ext.headerOf({
      NAME: "content-type",
      HEADERS: "Content-Type: application/json\nX-Test: yes",
    }),
  );
  await bench("Fetch", "fetchText (1KB mock)", () =>
    ext.fetchText({ URL: "https://bench.test/body", FORMAT: "text" }),
  );
  env.close();
}

/* ---------------- IndexedDB ---------------- */
{
  const fake = createFakeIndexedDB();
  const env = await loadExtension("IndexedDB", {
    globals: { indexedDB: fake, IDBKeyRange: FakeKeyRange },
  });
  const ext = env.instance;
  await ext.openDatabase({ NAME: "benchdb", VERSION: 1 });
  await ext.createStore({
    STORE: "records",
    KEYPATH: "id",
    AUTOINC: "false",
  });
  await ext.createIndex({
    INDEX: "byName",
    STORE: "records",
    KEYPATH: "name",
    UNIQUE: "false",
    MULTIENTRY: "false",
  });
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
  const equals = JSON.parse(
    await ext.searchField({
      STORE: "records",
      FIELD: "name",
      MATCH: "equals",
      VALUE: "Name-0750",
    }),
  );
  const contains = JSON.parse(
    await ext.searchStore({ STORE: "records", TEXT: "needle" }),
  );
  const limited = JSON.parse(
    await ext.searchStoreLimit({ STORE: "records", TEXT: "", LIMIT: "10" }),
  );
  snapshots.IndexedDB = {
    equalsId: equals.map((record) => record.id),
    containsCount: contains.length,
    limitedCount: limited.length,
  };
  await bench("IndexedDB", "searchField(index equals)", () =>
    ext.searchField({
      STORE: "records",
      FIELD: "name",
      MATCH: "equals",
      VALUE: "Name-0750",
    }),
  );
  await bench("IndexedDB", "searchField(key greater-than)", () =>
    ext.searchField({
      STORE: "records",
      FIELD: "id",
      MATCH: "greater-than",
      VALUE: "995",
    }),
  );
  await bench("IndexedDB", "searchStore(contains)", () =>
    ext.searchStore({ STORE: "records", TEXT: "needle" }),
  );
  await bench("IndexedDB", "searchStoreLimit(all, limit 10)", () =>
    ext.searchStoreLimit({ STORE: "records", TEXT: "", LIMIT: "10" }),
  );
  await bench("IndexedDB", "searchFieldLimit(exists, limit 10)", () =>
    ext.searchFieldLimit({
      STORE: "records",
      FIELD: "name",
      MATCH: "exists",
      VALUE: "",
      LIMIT: "10",
    }),
  );
  env.close();
}

/* ---------------- OptomisedBlocks ---------------- */
{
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

  // Load in the host realm, like an unsandboxed browser extension, so plain
  // object cloning is measured without Node vm-context allocation overhead.
  let runtime;
  let instance = null;
  runtime = {
    targets: [],
    stageWidth: 480,
    stageHeight: 360,
    sequencer: {
      stepThread(thread) {
        thread.status = 4;
      },
    },
    on() {},
    off() {},
    threads: [],
    compilerOptions: { enabled: false },
    getTargetForStage() {
      return this.targets.find((t) => t.isStage) || null;
    },
  };
  const sameRealmScratch = {
    Cast: {
      toNumber(v) {
        const n = Number(v);
        return Number.isNaN(n) ? 0 : n;
      },
      toString(v) {
        return v === null || v === undefined ? "" : String(v);
      },
      toBoolean(v) {
        return Boolean(v);
      },
    },
    extensions: {
      unsandboxed: true,
      register(ext) {
        instance = ext;
      },
    },
    vm: {
      runtime,
      editingTarget: null,
      extensionManager: { refreshBlocks() {} },
    },
    fetch: async () => ({ ok: false, status: 0 }),
  };
  globalThis.Scratch = sameRealmScratch;
  const sameRealmBundle = `${root}OptomisedBlocks/dist/extension.js`;
  nodeVm.runInThisContext(fs.readFileSync(sameRealmBundle, "utf8"), {
    filename: sameRealmBundle,
  });
  if (!instance) throw new Error("OptomisedBlocks did not register");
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
  const statementCount = 20;
  for (let i = 1; i <= statementCount; i += 1) {
    const id = `b${i}`;
    const next = i < statementCount ? `b${i + 1}` : null;
    sourceBlocks.set(
      id,
      makeBlock(
        id,
        { NUM: [String(i), null] },
        { VALUE: { shadow: `s${i}` } },
        next,
        "c1",
      ),
    );
    sourceBlocks.set(
      `s${i}`,
      makeBlock(`s${i}`, { NUM: [String(i * 7), null] }, {}, null, id, true),
    );
  }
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
  const ext = instance;
  ext.add({ FUNC_NAME: "f" }, util);
  ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  await bench("OptomisedBlocks", "run (cached container)", () => {
    ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  });
  await bench("OptomisedBlocks", "build+run (20-block clone)", () => {
    ext.clear({ FUNC_NAME: "f" });
    ext.add({ FUNC_NAME: "f" }, util);
    ext.run({ FUNC_NAME: "f", RUN_MODE: "now" }, util);
  });
}

/* ---------------- PenTablet ---------------- */
{
  const sockets = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.closed = false;
      sockets.push(this);
    }
    close() {
      this.closed = true;
      this.readyState = 3;
      if (this.onclose) this.onclose({});
    }
    open() {
      this.readyState = 1;
      if (this.onopen) this.onopen({});
    }
    message(data) {
      if (this.onmessage) this.onmessage({ data: JSON.stringify(data) });
    }
  }
  const env = await loadExtension("PenTablet", {
    globals: { WebSocket: FakeSocket },
    fetch: async () => ({
      ok: true,
      status: 200,
      async json() {
        return { pointer_mode: "pen", pressure: true, seq: 9 };
      },
    }),
  });
  const ext = env.instance;
  env.runtime.startHats = () => {};
  ext.connect({ URL: "ws://127.0.0.1:9999/ws" });
  sockets[0].open();
  sockets[0].message({
    type: "hello",
    pointer_mode: "pen",
    pressure: true,
    seq: 5,
  });
  let sequence = 100;
  const sendPointer = () => {
    sockets[0].message({
      type: "pointer",
      kind: "move",
      x: 0.5,
      y: 0.5,
      pressure: 0.5,
      tool: "pen",
      seq: (sequence += 1),
    });
  };
  sendPointer();
  snapshots.PenTablet = {
    penX: ext.penX(),
    stageX: ext.stageX(),
    pressure: ext.pressure(),
  };
  await bench("PenTablet", "pointer event", () => {
    sendPointer();
    return ext.stageX();
  });
  await bench("PenTablet", "stageX", () => ext.stageX());
  await bench("PenTablet", "penX", () => ext.penX());
  ext.disconnect();
  env.close();
}

/* ---------------- SandUI ---------------- */
{
  const env = await loadExtension("SandUI");
  const ext = env.instance;
  const overlay = env.dom.getElementById("__ui_extension_overlay__");
  ext.addUI({
    TYPE: "label",
    ID: "lbl",
    X: 1,
    Y: 2,
    W: 100,
    H: 20,
    TEXT: "hello",
    COLOR: "#ff0000",
  });
  ext.addUI({
    TYPE: "terminal",
    ID: "term",
    X: 0,
    Y: 100,
    W: 300,
    H: 150,
    TEXT: "",
    COLOR: "#ffffff",
  });
  ext.setTerminalMode({ ID: "term", MODE: "plain" });
  for (let i = 0; i < 500; i += 1) {
    ext.appendUI({ ID: "term", TEXT: `line ${i}` });
  }
  const form = overlay.querySelector("form");
  const log = form.parentElement.childNodes[0];
  snapshots.SandUI = {
    elements: overlay.children.length,
    terminalLines: log.childNodes.length,
  };
  await bench("SandUI", "setUIText", () =>
    ext.setUIText({ ID: "lbl", TEXT: "updated" }),
  );
  await bench("SandUI", "appendUI(terminal, capped 500)", () =>
    ext.appendUI({ ID: "term", TEXT: "bench line" }),
  );
  await bench("SandUI", "stageSize", () =>
    ext.stageSize({ DIM: "width" }),
  );
  env.close();
}

/* ---------------- SenseColor ---------------- */
{
  const env = await loadExtension("SenseColor");
  const renderer = env.renderer;
  const stageDrawable = {
    id: 0,
    skin: { id: "backdrop1" },
    constructor: {
      sampleColor4b(point, drawable, out) {
        out[0] = 200;
        out[1] = 100;
        out[2] = 50;
        out[3] = 255;
      },
    },
    updateCPURenderAttributes() {},
  };
  let spriteAlpha = 255;
  const spriteDrawable = {
    id: 1,
    skin: { id: "sprite1" },
    constructor: {
      sampleColor4b(point, drawable, out) {
        out[0] = 10;
        out[1] = 20;
        out[2] = 30;
        out[3] = spriteAlpha;
      },
    },
    updateCPURenderAttributes() {},
    isTouching(point) {
      return point[0] >= -10 && point[0] <= 10 && point[1] >= -10 && point[1] <= 10;
    },
  };
  renderer._allDrawables = [stageDrawable, spriteDrawable];
  renderer._visibleDrawList = [spriteDrawable];
  renderer._drawList = [spriteDrawable];
  renderer._touchingBounds = () => ({
    left: -10,
    right: 10,
    bottom: -10,
    top: 10,
    width: 20,
    height: 20,
  });
  renderer._candidatesTouching = () => [{ id: 1, drawable: spriteDrawable }];
  env.runtime.getTargetForStage().effects = {};
  const util = { target: { drawableID: 1 } };
  const ext = env.instance;
  snapshots.SenseColor = {
    opaque: ext.colorUnder({}, util),
  };
  await bench("SenseColor", "colorUnder(opaque sprite)", () =>
    ext.colorUnder({}, util),
  );
  spriteAlpha = 128;
  await bench("SenseColor", "colorUnder(translucent sprite)", () =>
    ext.colorUnder({}, util),
  );
  const candidates = Array.from({ length: 32 }, (_, index) => ({
    id: index + 2,
    skin: { id: `bench-layer-${index}` },
    constructor: spriteDrawable.constructor,
  }));
  const originalBounds = renderer._touchingBounds;
  const originalIsTouching = spriteDrawable.isTouching;
  renderer._touchingBounds = () => ({
    left: -200,
    right: 200,
    bottom: -150,
    top: 150,
    width: 400,
    height: 300,
  });
  spriteDrawable.isTouching = () => true;
  renderer._candidatesTouching = () =>
    candidates.map((drawable, index) => ({ id: index + 2, drawable }));
  spriteAlpha = 128;
  snapshots.SenseColor.candidates32 = ext.colorUnder({}, util);
  await bench("SenseColor", "colorUnder(32 translucent candidates, 256 grid)", () =>
    ext.colorUnder({}, util),
  );
  spriteAlpha = 255;
  await bench("SenseColor", "colorUnder(32 candidates, opaque front)", () =>
    ext.colorUnder({}, util),
  );
  renderer._touchingBounds = originalBounds;
  spriteDrawable.isTouching = originalIsTouching;
  env.close();
}

/* ---------------- TerminalBridge ---------------- */
{
  let mode = "ok";
  const fetchMock = async () => {
    if (mode === "error") {
      return {
        ok: false,
        status: 500,
        text: async () => JSON.stringify({ error: "boom" }),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ stdout: "hello\n", stderr: "", returncode: 0 }),
    };
  };
  const env = await loadExtension("TerminalBridge", { fetch: fetchMock });
  const ext = env.instance;
  env.sandbox.Scratch.fetch = fetchMock;
  ext.setBridgeUrlBlock({ URL: "http://127.0.0.1:9999/run" });
  ext.setBridgePasswordBlock({ PASSWORD: "bench-password" });
  snapshots.TerminalBridge = {
    output: await ext.runCommand({ CMD: "echo hello" }),
    url: ext.bridgeUrlBlock(),
  };
  mode = "ok";
  await bench("TerminalBridge", "runCommand(ok mock)", () =>
    ext.runCommand({ CMD: "echo hello" }),
  );
  mode = "error";
  await bench("TerminalBridge", "runCommand(http 500 mock)", () =>
    ext.runCommand({ CMD: "fail" }),
  );
  env.close();
}

/* ---------------- UnkernelLinux ---------------- */
{
  let kernelOptions = null;
  const sdk = {
    opfsBlocker: () => "benchmark harness",
    createKernel: async (options) => {
      kernelOptions = options;
      const width = options.display.width;
      const height = options.display.height;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < data.length; i += 1) data[i] = i & 255;
      return {
        frame() {
          return { width, height, data };
        },
        async exec() {
          return { stdout: "", stderr: "", exitCode: 0 };
        },
        async spawn() {
          return {
            async write() {},
            kill() {},
            close: async () => {},
            resize() {},
          };
        },
        async stop() {},
        resize() {},
        write() {},
      };
    },
  };
  const env = await loadExtension("UnkernelLinux", {
    syntheticModules: { "*": sdk },
  });
  const ext = env.instance;
  await ext.bootLinux({
    MEM: 512,
    W: 640,
    H: 480,
    DISTRO: "alpine",
  });
  const jsonSample = ext.linuxImage({ TYPE: "json" });
  const compactSample = ext.linuxImage({ TYPE: "rgba-base64" });
  const compactIsJson = compactSample.startsWith("{");
  snapshots.UnkernelLinux = {
    running: ext.linuxRunning(),
    width: ext.linuxFrameWidth(),
    height: ext.linuxFrameHeight(),
    jsonBytes: jsonSample.length,
    compactBytes: compactIsJson ? compactSample.length : null,
    kernelHasDisplay: Boolean(kernelOptions && kernelOptions.display),
  };
  probeFrameMemory("UnkernelLinux json 640x480", () =>
    ext.linuxImage({ TYPE: "json" }),
  );
  probeFrameMemory("UnkernelLinux rgba-base64 640x480", () =>
    ext.linuxImage({ TYPE: "rgba-base64" }),
  );
  await bench("UnkernelLinux", "linuxImage(json, 640x480)", () =>
    ext.linuxImage({ TYPE: "json" }),
  );
  if (compactIsJson) {
    await bench("UnkernelLinux", "linuxImage(rgba-base64, 640x480)", () =>
      ext.linuxImage({ TYPE: "rgba-base64" }),
    );
  } else {
    notes.push(
      "UnkernelLinux compact rgba-base64 export is unavailable in this build; json benchmark only.",
    );
  }
  await ext.stopLinux();
  env.close();

  const benchResolution = async (width, height, label) => {
    const resEnv = await loadExtension("UnkernelLinux", {
      syntheticModules: { "*": sdk },
    });
    const resExt = resEnv.instance;
    await resExt.bootLinux({
      MEM: 512,
      W: width,
      H: height,
      DISTRO: "alpine",
    });
    probeFrameMemory(`UnkernelLinux json ${label}`, () =>
      resExt.linuxImage({ TYPE: "json" }),
    );
    probeFrameMemory(`UnkernelLinux rgba-base64 ${label}`, () =>
      resExt.linuxImage({ TYPE: "rgba-base64" }),
    );
    await bench("UnkernelLinux", `linuxImage(json, ${width}x${height})`, () =>
      resExt.linuxImage({ TYPE: "json" }),
    );
    if (compactIsJson) {
      await bench(
        "UnkernelLinux",
        `linuxImage(rgba-base64, ${width}x${height})`,
        () => resExt.linuxImage({ TYPE: "rgba-base64" }),
      );
    }
    await resExt.stopLinux();
    resEnv.close();
  };
  await benchResolution(1280, 720, "1280x720");
  await benchResolution(1920, 1080, "1920x1080");
}

/* ---------------- VMTools ---------------- */
{
  const env = await loadExtension("VMTools", {
    globals: { innerWidth: 640, innerHeight: 360 },
  });
  const ext = env.instance;
  const canvas = env.renderer.canvas;
  canvas.width = 640;
  canvas.height = 360;
  const pixels = new Uint8ClampedArray(640 * 360 * 4);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = i & 255;
  const imageData = { width: 640, height: 360, data: pixels };
  canvas._ctx.getImageData = () => imageData;
  const tools = env.sandbox.__VM_TOOLS__;
  const jsonSample = tools.captureCanvas("json");
  const compactSample = tools.captureCanvas("rgba-base64");
  const compactIsObject = compactSample && typeof compactSample === "object";
  snapshots.VMTools = {
    width: jsonSample.width,
    height: jsonSample.height,
    jsonBytes: JSON.stringify(jsonSample).length,
    compactBytes: compactIsObject
      ? JSON.stringify(compactSample).length
      : null,
  };
  const setCanvasSize = (width, height) => {
    canvas.width = width;
    canvas.height = height;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < pixels.length; i += 1) pixels[i] = i & 255;
    const imageData = { width, height, data: pixels };
    canvas._ctx.getImageData = () => imageData;
  };
  probeFrameMemory("VMTools json 640x360", () => tools.captureCanvas("json"));
  probeFrameMemory("VMTools rgba-base64 640x360", () =>
    tools.captureCanvas("rgba-base64"),
  );
  await bench("VMTools", "captureCanvas(json, 640x360)", () =>
    tools.captureCanvas("json"),
  );
  await bench("VMTools", "captureCanvas(png, 640x360)", () =>
    tools.captureCanvas("png"),
  );
  if (compactIsObject) {
    await bench("VMTools", "captureCanvas(rgba-base64, 640x360)", () =>
      tools.captureCanvas("rgba-base64"),
    );
    if (typeof tools.captureFullscreen === "function") {
      await bench("VMTools", "captureFullscreen(rgba-base64, 640x360)", () =>
        tools.captureFullscreen("rgba-base64"),
      );
    }
  } else {
    notes.push(
      "VMTools compact rgba-base64 capture is unavailable in this build; json/png benchmarks only.",
    );
  }
  for (const [width, height, label] of [
    [1280, 720, "1280x720"],
    [1920, 1080, "1920x1080"],
  ]) {
    setCanvasSize(width, height);
    probeFrameMemory(`VMTools json ${label}`, () => tools.captureCanvas("json"));
    if (compactIsObject) {
      probeFrameMemory(`VMTools rgba-base64 ${label}`, () =>
        tools.captureCanvas("rgba-base64"),
      );
    }
    await bench("VMTools", `captureCanvas(json, ${width}x${height})`, () =>
      tools.captureCanvas("json"),
    );
    if (compactIsObject) {
      await bench(
        "VMTools",
        `captureCanvas(rgba-base64, ${width}x${height})`,
        () => tools.captureCanvas("rgba-base64"),
      );
    }
  }
  env.close();
}

/* ---------------- Report ---------------- */
const metadata = {
  label,
  timestamp: new Date().toISOString(),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  osRelease: os.release(),
  cpu: os.cpus()[0] ? os.cpus()[0].model : "unknown",
  cpuCount: os.cpus().length,
  totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
  gitCommit: gitCommit(),
  configuration: {
    defaultMinMs,
    defaultWarmupMs,
    defaultSamples,
  },
  notes,
};

if (jsonMode) {
  process.stdout.write(
    `${JSON.stringify(
      {
        metadata,
        results,
        snapshots,
        frameMemory,
      },
      null,
      2,
    )}\n`,
  );
} else {
  console.log(
    `Benchmark ${label} | Node ${metadata.node} | ${metadata.platform}/${metadata.arch} | ${metadata.cpu} | commit ${metadata.gitCommit}`,
  );
  console.log(
    `Configuration: minMs=${defaultMinMs}, warmupMs=${defaultWarmupMs}, samples=${defaultSamples}`,
  );
  console.log("");
  console.log(
    "Extension".padEnd(17),
    "Benchmark".padEnd(40),
    "median ops/s".padEnd(14),
    "p95 ops/s".padEnd(14),
    "spread%".padEnd(8),
    "ms/op",
  );
  for (const row of results) {
    console.log(
      row.extension.padEnd(17),
      row.name.padEnd(40),
      formatOps(row.medianOpsPerSec).padEnd(14),
      formatOps(row.p95OpsPerSec).padEnd(14),
      `${row.spreadPct.toFixed(1)}%`.padEnd(8),
      row.medianMsPerOp,
    );
  }
  console.log("");
  console.log("Correctness / size snapshots:");
  for (const [extension, values] of Object.entries(snapshots)) {
    console.log(`  ${extension}: ${JSON.stringify(values)}`);
  }
  if (Object.keys(frameMemory).length) {
    console.log("");
    console.log("Frame memory probes:");
    for (const [key, values] of Object.entries(frameMemory)) {
      console.log(`  ${key}: ${JSON.stringify(values)}`);
    }
  }
  if (notes.length) {
    console.log("");
    console.log("Notes:");
    for (const note of notes) console.log(`  - ${note}`);
  }
}

process.exit(0);
