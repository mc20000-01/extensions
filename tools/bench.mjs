// Repeatable microbenchmarks and edge-case snapshots for the extensions.
// Run after building: node tools/bench.mjs
import fs from "node:fs";
import vm from "node:vm";
import { manifest as moreMathsManifest, registered as moreMaths, defaultArgs, blockSpecs, util as moreMathsUtil } from "../MoreMaths/test/harness.mjs";

const sink = { value: 0 };
const results = [];

function bench(extension, name, fn, minMs = 120) {
  // Warm up the JIT.
  for (let i = 0; i < 200; i++) sink.value = fn();
  let iterations = 1;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) sink.value = fn();
    const elapsed = performance.now() - start;
    if (elapsed >= 20 || iterations >= 1 << 24) break;
    iterations *= 2;
  }
  const rounds = [];
  for (let r = 0; r < 5; r++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) sink.value = fn();
    const elapsed = performance.now() - start;
    if (elapsed > 0) rounds.push(iterations / (elapsed / 1000));
  }
  rounds.sort((a, b) => a - b);
  const ops = rounds[Math.floor(rounds.length / 2)] || 0;
  results.push({ extension, name, ops: Math.round(ops) });
  return ops;
}

function formatOps(ops) {
  return ops >= 1e6 ? `${(ops / 1e6).toFixed(2)}M` : `${(ops / 1e3).toFixed(1)}k`;
}

/* ---------------- More Maths ---------------- */
const moreMathsByOpcode = Object.fromEntries(blockSpecs().map((b) => [b.opcode, b]));
const mm = (opcode, overrides = {}) => {
  const entry = moreMathsByOpcode[opcode];
  if (!entry) throw new Error(`missing MoreMaths opcode ${opcode}`);
  return moreMaths[opcode](defaultArgs(entry, overrides), moreMathsUtil);
};

const mmAccuracy = {
  gammaHalf: mm("gammaFunction", { X: 0.5 }),
  gamma5: mm("gammaFunction", { X: 5 }),
  gammaLarge: mm("gammaFunction", { X: 171 }),
  logGamma5: mm("logGammaFunction", { X: 5 }),
  normalPdf: mm("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 1 }),
  normalPdfZeroSd: mm("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: 0 }),
  normalQuantileTail: mm("normalQuantile", { PROBABILITY: 1e-12, MEAN: 0, DEVIATION: 1 }),
  isPrimeSafeLarge: mm("isPrime", { N: 9007199254740881 }),
  isPrimeUnsafe: mm("isPrime", { N: 2 ** 61 - 1 }),
  isPrimeCarmichael: mm("isPrime", { N: 341550071728321 }),
  mobius30: mm("mobius", { N: 30 }),
  mobius36: mm("mobius", { N: 36 }),
  toBaseBig: mm("numberToBase", { N: Number.MAX_SAFE_INTEGER, BASE: 7 }),
  digits: mm("digitSum", { N: 1234567890 }),
  roman: mm("toRomanNumerals", { N: 1994 }),
  fromRoman: mm("fromRomanNumerals", { TEXT: "MCMXCIV" }),
};

bench("MoreMaths", "gamma", () => mm("gammaFunction", { X: 5.5 }));
bench("MoreMaths", "logGamma(250.5)", () => mm("logGammaFunction", { X: 250.5 }));
bench("MoreMaths", "logGamma(250)", () => mm("logGammaFunction", { X: 250 }));
bench("MoreMaths", "normalQuantile", () => mm("normalQuantile", { PROBABILITY: 0.975, MEAN: 0, DEVIATION: 1 }));
bench("MoreMaths", "normalCdf", () => mm("normalCdf", { VALUE: 1.5, MEAN: 0, DEVIATION: 1 }));
bench("MoreMaths", "isPrime(safe large)", () => mm("isPrime", { N: 9007199254740881 }));
bench("MoreMaths", "isPrime(999983)", () => mm("isPrime", { N: 999983 }));
bench("MoreMaths", "mobius(9436560)", () => mm("mobius", { N: 9_436_560 }));
bench("MoreMaths", "toBase", () => mm("numberToBase", { N: 9876543210123, BASE: 36 }));
bench("MoreMaths", "randomNormal", () => mm("randomNormal", { MEAN: 0, DEVIATION: 1 }));
bench("MoreMaths", "listMean", () => mm("listMean", { LIST: "testList" }));
bench("MoreMaths", "convertTemperature", () => mm("convertTemperature", { TEMPERATURE: 37, FROM: "celsius", TO: "fahrenheit" }));

/* ---------------- Built extension loader ---------------- */
function loadExtension(dir, file = "dist/extension.js", setupGlobals = () => {}) {
  let instance = null;
  const Scratch = {
    Cast: {
      toNumber(value) {
        const n = Number(value);
        return Number.isNaN(n) ? 0 : n;
      },
      toString(value) {
        return value === null || value === undefined ? "" : String(value);
      },
      toBoolean(value) {
        return Boolean(value);
      },
    },
    extensions: {
      unsandboxed: true,
      register(ext) {
        instance = ext;
      },
    },
    vm: {
      runtime: {
        on() {},
        off() {},
        targets: [],
        stageWidth: 480,
        stageHeight: 360,
        sequencer: {},
        threads: [],
        compilerOptions: { enabled: false },
        getTargetForStage() {
          return null;
        },
      },
      editingTarget: null,
      extensionManager: { refreshBlocks() {} },
    },
    fetch: async () => ({ ok: false, status: 0 }),
  };
  globalThis.Scratch = Scratch;
  setupGlobals(Scratch);
  const code = fs.readFileSync(new URL(`../${dir}/${file}`, import.meta.url), "utf8");
  vm.runInThisContext(code, { filename: `${dir}/${file}` });
  if (!instance) throw new Error(`${dir} did not register`);
  return instance;
}

/* ---------------- Advanced Timers ---------------- */
{
  const ext = loadExtension("AdvancedTimers");
  ext.start({ NAME: "bench" });
  ext.start({ NAME: "other" });
  const tAccuracy = {
    elapsedMs: ext.elapsed({ NAME: "bench", UNIT: "ms" }),
    lastDefault: ext.last({ NAME: "missing", UNIT: "µs" }),
    formatMs: ext.formatTime({ VALUE: 1, UNIT: "ms" }),
    formatMicro: ext.formatTime({ VALUE: 1, UNIT: "µs" }),
    unknownUnit: ext.formatTime({ VALUE: 1, UNIT: "parsec" }),
  };
  bench("AdvancedTimers", "elapsed(ms)", () => ext.elapsed({ NAME: "bench", UNIT: "ms" }));
  bench("AdvancedTimers", "elapsed(µs)", () => ext.elapsed({ NAME: "bench", UNIT: "µs" }));
  bench("AdvancedTimers", "nowIn(ms)", () => ext.nowIn({ UNIT: "ms" }));
  bench("AdvancedTimers", "formatTime(ms)", () => ext.formatTime({ VALUE: 1.2345, UNIT: "ms" }));
  console.log("AdvancedTimers accuracy:", JSON.stringify(tAccuracy));
}

/* ---------------- Fetch utilities ---------------- */
{
  const ext = loadExtension("Fetch");
  const fAccuracy = {
    queryToJson: ext.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }),
    queryFromJson: ext.queryFromJSON({ JSON: '{"a":["1","2"],"b":"hello world"}' }),
    base64: ext.base64Encode({ TEXT: "hello world" }),
    decoded: ext.base64Decode({ TEXT: "aGVsbG8gd29ybGQ=" }),
    headerOf: ext.headerOf({ NAME: "content-type", HEADERS: "Content-Type: application/json\nX-Test: yes" }),
  };
  bench("Fetch", "queryToJSON", () => ext.queryToJSON({ TEXT: "?a=1&b=hello%20world&a=2" }));
  bench("Fetch", "queryFromJSON", () => ext.queryFromJSON({ JSON: '{"a":["1","2"],"b":"hello world"}' }));
  bench("Fetch", "base64Encode", () => ext.base64Encode({ TEXT: "The quick brown fox jumps over the lazy dog" }));
  bench("Fetch", "headerOf", () => ext.headerOf({ NAME: "content-type", HEADERS: "Content-Type: application/json\nX-Test: yes" }));
  bench("Fetch", "setHeader", () => {
    ext.setHeader({ NAME: "X-Test", VALUE: "value" });
    return 0;
  });
  console.log("Fetch accuracy:", JSON.stringify(fAccuracy));
}

/* ---------------- Drive VFS path handling ---------------- */
{
  const ext = loadExtension("DriveVFS", "dist/extension.js", () => {
    if (!globalThis.crypto) {
      globalThis.crypto = {};
    }
    if (!globalThis.crypto.subtle) {
      globalThis.crypto.subtle = {
        digest: async () => new Uint8Array(32),
        importKey: async () => ({}),
        deriveKey: async () => ({}),
        encrypt: async () => new ArrayBuffer(0),
        decrypt: async () => new ArrayBuffer(0),
      };
    }
  });
  await ext.make({ TYPE: "drive", PATH: "", NAME: "bench" });
  await ext.make({ TYPE: "folder", PATH: "!/bench/nested", NAME: "" });
  const dAccuracy = {
    root: ext.exists({ PATH: "!" }),
    nested: ext.exists({ PATH: "!/bench/nested" }),
    dotdot: ext.exists({ PATH: "!/bench/../bench/nested" }),
    missing: ext.exists({ PATH: "!/missing" }),
  };
  bench("DriveVFS", "exists(canonical)", () => ext.exists({ PATH: "!/bench/nested" }));
  bench("DriveVFS", "exists(normalize)", () => ext.exists({ PATH: "!/bench/./x/../nested/" }));
  console.log("DriveVFS accuracy:", JSON.stringify(dAccuracy));
}

/* ---------------- Report ---------------- */
console.log("");
console.log("Extension".padEnd(18), "Benchmark".padEnd(26), "ops/sec");
for (const row of results) {
  console.log(row.extension.padEnd(18), row.name.padEnd(26), formatOps(row.ops));
}
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ results, moreMaths: mmAccuracy }, null, 2));
}
