// Numerical stability, distribution parameter validation and tail accuracy.
import fs from "node:fs";
import { registered as ext, defaultArgs, blockSpecs, util } from "./harness.mjs";

const COVERAGE_DIR = new URL(".coverage/", import.meta.url).pathname;
fs.mkdirSync(COVERAGE_DIR, { recursive: true });
const TAG = "v7";

let checks = 0;
const failures = [];
const byOpcode = Object.fromEntries(blockSpecs().map((b) => [b.opcode, b]));
const called = new Set();
function call(opcode, overrides = {}) {
  called.add(opcode);
  const entry = byOpcode[opcode];
  if (!entry) throw new Error(`unknown opcode ${opcode}`);
  return ext[opcode](defaultArgs(entry, overrides), util);
}
function close(name, actual, expected, relTol = 1e-9) {
  checks += 1;
  if (typeof actual !== "number" || !Number.isFinite(actual)) {
    failures.push(`${name}: expected ~${expected}, got ${actual}`);
    return;
  }
  const rel = Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-300);
  if (rel > relTol) failures.push(`${name}: expected ~${expected}, got ${actual} (rel ${rel.toExponential(2)})`);
}
function absClose(name, actual, expected, tol = 1e-12) {
  checks += 1;
  if (typeof actual !== "number" || !Number.isFinite(actual)) {
    failures.push(`${name}: expected ~${expected}, got ${actual}`);
    return;
  }
  if (Math.abs(actual - expected) > tol) failures.push(`${name}: expected ~${expected}, got ${actual}`);
}
function eq(name, actual, expected) {
  checks += 1;
  if (!Object.is(actual, expected)) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function ok(name, condition) {
  checks += 1;
  if (!condition) failures.push(`${name}: condition failed`);
}
function isNan(name, actual) {
  checks += 1;
  if (!Number.isNaN(actual)) failures.push(`${name}: expected NaN, got ${actual}`);
}
const listVars = new Map();
let listCounter = 0;
function lst(value) {
  const name = `N${(listCounter += 1)}`;
  listVars.set(name, { id: name, type: "list", name, value });
  util.target.lookupVariableById = (id) => listVars.get(id) || null;
  util.target.lookupVariableByNameAndType = (nm) => listVars.get(nm) || null;
  util.target.lookupList = (nm) => listVars.get(nm) || null;
  return name;
}

/* ---------------- normal tails ---------------- */
close(
  "normal lower tail -8",
  call("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
  6.220960574271784e-16,
  1e-10,
);
close(
  "normal lower tail -10",
  call("normalCdf", { VALUE: -10, MEAN: 0, DEVIATION: 1 }),
  7.619853024160527e-24,
  1e-9,
);
close(
  "normal center cdf",
  call("normalCdf", { VALUE: 0, MEAN: 0, DEVIATION: 1 }),
  0.5,
  1e-15,
);
close(
  "normal upper tail symmetry",
  call("normalCdf", { VALUE: 8, MEAN: 0, DEVIATION: 1 }) +
    call("normalCdf", { VALUE: -8, MEAN: 0, DEVIATION: 1 }),
  1,
  1e-15,
);
absClose("normal cdf -Infinity", call("normalCdf", { VALUE: -Infinity, MEAN: 0, DEVIATION: 1 }), 0);
absClose("normal cdf +Infinity", call("normalCdf", { VALUE: Infinity, MEAN: 0, DEVIATION: 1 }), 1);
close(
  "log-normal lower tail",
  call("logNormalCdf", { X: Math.exp(-8), MEAN: 0, DEVIATION: 1 }),
  6.220960574271784e-16,
  1e-9,
);
close("log-normal pdf center", call("logNormalPdf", { X: 1, MEAN: 0, DEVIATION: 1 }), 1 / Math.sqrt(2 * Math.PI), 1e-12);

/* ---------------- invalid distribution parameters ---------------- */
for (const sd of [0, -1, NaN, Infinity]) {
  isNan(`normal pdf invalid sd ${sd}`, call("normalPdf", { VALUE: 1, MEAN: 0, DEVIATION: sd }));
  isNan(`normal cdf invalid sd ${sd}`, call("normalCdf", { VALUE: 1, MEAN: 0, DEVIATION: sd }));
  isNan(`normal quantile invalid sd ${sd}`, call("normalQuantile", { PROBABILITY: 0.5, MEAN: 0, DEVIATION: sd }));
  isNan(`log-normal pdf invalid sd ${sd}`, call("logNormalPdf", { X: 1, MEAN: 0, DEVIATION: sd }));
  isNan(`log-normal cdf invalid sd ${sd}`, call("logNormalCdf", { X: 1, MEAN: 0, DEVIATION: sd }));
}
isNan("normal pdf NaN value", call("normalPdf", { VALUE: NaN, MEAN: 0, DEVIATION: 1 }));
isNan("normal cdf NaN value", call("normalCdf", { VALUE: NaN, MEAN: 0, DEVIATION: 1 }));
absClose("normal pdf Infinity value", call("normalPdf", { VALUE: Infinity, MEAN: 0, DEVIATION: 1 }), 0);
close("normal pdf peak", call("normalPdf", { VALUE: 0, MEAN: 0, DEVIATION: 1 }), 1 / Math.sqrt(2 * Math.PI), 1e-12);

/* ---------------- shape validation ---------------- */
for (const bad of [0, -1, NaN, Infinity]) {
  isNan(`beta cdf invalid a ${bad}`, call("betaCdf", { X: 0.5, A: bad, B: 2 }));
  isNan(`beta cdf invalid b ${bad}`, call("betaCdf", { X: 0.5, A: 2, B: bad }));
  isNan(`beta pdf invalid a ${bad}`, call("betaPdf", { X: 0.5, A: bad, B: 2 }));
  isNan(`beta quantile invalid a ${bad}`, call("betaQuantile", { PROBABILITY: 0.5, A: bad, B: 2 }));
  isNan(`beta quantile invalid b ${bad}`, call("betaQuantile", { PROBABILITY: 0.5, A: 2, B: bad }));
  isNan(`gamma cdf invalid shape ${bad}`, call("gammaCdf", { X: 1, SHAPE: bad, SCALE: 1 }));
  isNan(`gamma quantile invalid shape ${bad}`, call("gammaQuantile", { PROBABILITY: 0.5, SHAPE: bad, SCALE: 1 }));
  isNan(`gamma cdf invalid scale ${bad}`, call("gammaCdf", { X: 1, SHAPE: 2, SCALE: bad }));
}
eq("beta quantile p=0 valid shapes", call("betaQuantile", { PROBABILITY: 0, A: 2, B: 2 }), 0);
eq("beta quantile p=1 valid shapes", call("betaQuantile", { PROBABILITY: 1, A: 2, B: 2 }), 1);
eq("gamma quantile p=0 valid shape", call("gammaQuantile", { PROBABILITY: 0, SHAPE: 2, SCALE: 1 }), 0);
eq("gamma quantile p=1 valid shape", call("gammaQuantile", { PROBABILITY: 1, SHAPE: 2, SCALE: 1 }), Infinity);

/* ---------------- stable moments and regression ---------------- */
const base = 1e15;
close(
  "variance large offset tiny spread",
  call("listPopulationVariance", { LIST: lst([base + 1, base + 2, base + 3]) }),
  2 / 3,
  1e-7,
);
close(
  "sample variance large offset",
  call("listSampleVariance", { LIST: lst([base + 1, base + 2, base + 3]) }),
  1,
  1e-7,
);
eq("variance constant zero", call("listPopulationVariance", { LIST: lst([7, 7, 7, 7]) }), 0);
eq("variance singleton sample zero", call("listSampleVariance", { LIST: lst([7]) }), 0);
close(
  "variance mixed signs",
  call("listPopulationVariance", { LIST: lst([-3, -1, 0, 2, 6]) }),
  9.36,
  1e-12,
);
const rx = [base + 1, base + 2, base + 3];
const ry = [2 * base + 2, 2 * base + 4, 2 * base + 6];
close("regression slope large offset", call("listRegressionSlope", { XS: lst(rx), YS: lst(ry) }), 2, 1e-9);
close("regression intercept large offset", call("listRegressionIntercept", { XS: lst(rx), YS: lst(ry) }), 0, 1e-6);
close("regression correlation large offset", call("listCorrelation", { XS: lst(rx), YS: lst(ry) }), 1, 1e-12);
close("regression r2 large offset", call("listRegressionRSquared", { XS: lst(rx), YS: lst(ry) }), 1, 1e-12);
close(
  "covariance large offset",
  call("listCovariance", { XS: lst(rx), YS: lst(ry), SAMPLE: false }),
  4 / 3,
  1e-7,
);
close(
  "regression near perfect correlation",
  call("listCorrelation", { XS: lst([1, 2, 3, 4]), YS: lst([2, 4.000000001, 6, 8]) }),
  1,
  1e-8,
);

/* ---------------- quantile round trips ---------------- */
for (const p of [1e-9, 1e-6, 0.001, 0.5, 0.999]) {
  const z = call("normalQuantile", { PROBABILITY: p, MEAN: 0, DEVIATION: 1 });
  close(
    `normal quantile round trip ${p}`,
    call("normalCdf", { VALUE: z, MEAN: 0, DEVIATION: 1 }),
    p,
    p <= 1e-6 ? 1e-6 : 1e-8,
  );
}
for (const p of [0.01, 0.5, 0.99]) {
  const x = call("betaQuantile", { PROBABILITY: p, A: 2, B: 5 });
  close(`beta quantile round trip ${p}`, call("betaCdf", { X: x, A: 2, B: 5 }), p, 1e-8);
  const g = call("gammaQuantile", { PROBABILITY: p, SHAPE: 3, SCALE: 2 });
  close(`gamma quantile round trip ${p}`, call("gammaCdf", { X: g, SHAPE: 3, SCALE: 2 }), p, 1e-8);
}
close("beta quantile symmetric median", call("betaQuantile", { PROBABILITY: 0.5, A: 20, B: 20 }), 0.5, 1e-7);
close(
  "gamma cdf shape three",
  call("gammaCdf", { X: 2, SHAPE: 3, SCALE: 1 }),
  1 - 5 * Math.exp(-2),
  1e-12,
);
const bigGamma = call("gammaQuantile", { PROBABILITY: 0.5, SHAPE: 1000, SCALE: 1 });
ok("gamma quantile large shape finite", Number.isFinite(bigGamma) && bigGamma > 900 && bigGamma < 1100);

/* ---------------- randomized independent reference checks ---------------- */
// Deterministic PRNG so failures reproduce exactly.
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function adaptiveSimpsonRef(fn, a, b, tol = 1e-12) {
  if (a === b) return 0;
  const fa = fn(a);
  const fb = fn(b);
  const m = (a + b) / 2;
  const fm = fn(m);
  const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
  const walk = (left, right, fl, fmiddle, fr, area, eps, depth) => {
    const middle = (left + right) / 2;
    const lm = (left + middle) / 2;
    const rm = (middle + right) / 2;
    const flm = fn(lm);
    const frm = fn(rm);
    const leftArea = ((middle - left) / 6) * (fl + 4 * flm + fmiddle);
    const rightArea = ((right - middle) / 6) * (fmiddle + 4 * frm + fr);
    const delta = leftArea + rightArea - area;
    if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
      return leftArea + rightArea + delta / 15;
    }
    return (
      walk(left, middle, fl, flm, fmiddle, leftArea, eps / 2, depth - 1) +
      walk(middle, right, fmiddle, frm, fr, rightArea, eps / 2, depth - 1)
    );
  };
  return walk(a, b, fa, fm, fb, whole, tol, 16);
}
// Lanczos log-gamma, independent of MoreMaths' implementation.
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028,
  771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];
function refLogGamma(z) {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - refLogGamma(1 - z);
  }
  const x = z - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i += 1) sum += LANCZOS[i] / (x + i);
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
}
const refNormalPdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
const refNormalCdf = (z) => 0.5 + adaptiveSimpsonRef(refNormalPdf, 0, z);
const refBetaPdf = (x, a, b) =>
  x <= 0 || x >= 1
    ? 0
    : Math.exp(
        (a - 1) * Math.log(x) +
          (b - 1) * Math.log(1 - x) -
          refLogGamma(a) -
          refLogGamma(b) +
          refLogGamma(a + b),
      );
const refBetaCdf = (x, a, b) =>
  x <= 0 ? 0 : x >= 1 ? 1 : adaptiveSimpsonRef((t) => refBetaPdf(t, a, b), 0, x);
const refGammaPdf = (x, shape, scale) =>
  x <= 0
    ? 0
    : Math.exp(
        (shape - 1) * Math.log(x) -
          x / scale -
          shape * Math.log(scale) -
          refLogGamma(shape),
      );
const refGammaCdf = (x, shape, scale) =>
  x <= 0 ? 0 : adaptiveSimpsonRef((t) => refGammaPdf(t, shape, scale), 0, x);
const meanRef = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const varianceRef = (values) => {
  const mean = meanRef(values);
  let sum = 0;
  for (const v of values) sum += (v - mean) * (v - mean);
  return sum / values.length;
};
const covarianceRef = (xs, ys) => {
  const mx = meanRef(xs);
  const my = meanRef(ys);
  let sum = 0;
  for (let i = 0; i < xs.length; i += 1) sum += (xs[i] - mx) * (ys[i] - my);
  return sum / xs.length;
};

const rng = makeRng(0x5eed1234);
for (let i = 0; i < 24; i += 1) {
  const z = rng() * 7 - 3.5;
  const mean = rng() * 8 - 4;
  const sd = 0.2 + rng() * 3;
  const value = mean + z * sd;
  close(
    `random normal cdf reference ${i}`,
    call("normalCdf", { VALUE: value, MEAN: mean, DEVIATION: sd }),
    refNormalCdf(z),
    1e-8,
  );
  close(
    `random normal pdf reference ${i}`,
    call("normalPdf", { VALUE: value, MEAN: mean, DEVIATION: sd }),
    refNormalPdf(z) / sd,
    1e-11,
  );
  const logMean = rng() * 2 - 1;
  const logSd = 0.2 + rng() * 1.5;
  const logValue = Math.exp(logMean + z * logSd);
  close(
    `random log-normal cdf reference ${i}`,
    call("logNormalCdf", { X: logValue, MEAN: logMean, DEVIATION: logSd }),
    refNormalCdf(z),
    1e-8,
  );
}
for (let i = 0; i < 12; i += 1) {
  const p = 0.01 + 0.98 * rng();
  const a = 1.1 + rng() * 5;
  const b = 1.1 + rng() * 5;
  const x = call("betaQuantile", { PROBABILITY: p, A: a, B: b });
  close(
    `random beta quantile reference ${i}`,
    refBetaCdf(x, a, b),
    p,
    1e-5,
  );
  const shape = 1.1 + rng() * 5;
  const scale = 0.5 + rng() * 2.5;
  const g = call("gammaQuantile", { PROBABILITY: p, SHAPE: shape, SCALE: scale });
  close(
    `random gamma quantile reference ${i}`,
    refGammaCdf(g, shape, scale),
    p,
    1e-5,
  );
}
for (let i = 0; i < 8; i += 1) {
  const a = 1.2 + rng() * 4;
  const b = 1.2 + rng() * 4;
  const x = 0.05 + 0.9 * rng();
  close(
    `random beta cdf reference ${i}`,
    call("betaCdf", { X: x, A: a, B: b }),
    refBetaCdf(x, a, b),
    1e-5,
  );
  const shape = 1.2 + rng() * 4;
  const scale = 0.5 + rng() * 2;
  const gx = (0.2 + rng() * (shape + 2)) * scale;
  close(
    `random gamma cdf reference ${i}`,
    call("gammaCdf", { X: gx, SHAPE: shape, SCALE: scale }),
    refGammaCdf(gx, shape, scale),
    1e-5,
  );
}
for (let i = 0; i < 8; i += 1) {
  const offset = 1e9 + rng() * 1e3;
  const count = 8 + Math.floor(rng() * 12);
  const xs = [];
  const ys = [];
  for (let j = 0; j < count; j += 1) {
    const x = offset + j + rng() * 0.001;
    xs.push(x);
    ys.push(2.5 * (x - offset) + 7 + (rng() - 0.5) * 0.02);
  }
  close(
    `random variance reference ${i}`,
    call("listPopulationVariance", { LIST: lst(xs) }),
    varianceRef(xs),
    1e-7,
  );
  const cov = covarianceRef(xs, ys);
  const varX = varianceRef(xs);
  close(
    `random regression slope reference ${i}`,
    call("listRegressionSlope", { XS: lst(xs), YS: lst(ys) }),
    cov / varX,
    1e-6,
  );
  const corr = cov / Math.sqrt(varX * varianceRef(ys));
  close(
    `random correlation reference ${i}`,
    call("listCorrelation", { XS: lst(xs), YS: lst(ys) }),
    corr,
    1e-6,
  );
}

console.log(`checks run: ${checks}`);
if (failures.length) {
  console.log(`FAILURES: ${failures.length}`);
  for (const line of failures) console.log(" -", line);
  process.exit(1);
}
console.log("ALL CHECKS PASSED");
fs.writeFileSync(`${COVERAGE_DIR}/${TAG}.json`, JSON.stringify([...called]));
console.log(`opcodes exercised: ${called.size} / ${Object.keys(byOpcode).length}`);
