// Small assertion helper for the repository test runner.
export async function test(name, fn) {
  let checks = 0;
  const failures = [];
  const fail = (message) => {
    failures.push(message);
  };
  const t = {
    eq(actual, expected, label = "") {
      checks += 1;
      if (!Object.is(actual, expected)) {
        fail(`${label || "eq"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
    deepEq(actual, expected, label = "") {
      checks += 1;
      let a;
      let b;
      try {
        a = JSON.stringify(actual);
        b = JSON.stringify(expected);
      } catch {
        a = String(actual);
        b = String(expected);
      }
      if (a !== b) fail(`${label || "deepEq"}: expected ${b}, got ${a}`);
    },
    ok(value, label = "") {
      checks += 1;
      if (!value) fail(`${label || "ok"}: expected truthy, got ${JSON.stringify(value)}`);
    },
    close(actual, expected, tolerance = 1e-9, label = "") {
      checks += 1;
      if (typeof actual !== "number" || !Number.isFinite(actual)) {
        fail(`${label || "close"}: expected ~${expected}, got ${actual}`);
        return;
      }
      const diff = Math.abs(actual - expected);
      const rel = diff / Math.max(1, Math.abs(expected));
      if (diff > tolerance && rel > tolerance) {
        fail(`${label || "close"}: expected ~${expected}, got ${actual} (diff ${diff})`);
      }
    },
    isNan(actual, label = "") {
      checks += 1;
      if (!Number.isNaN(actual)) fail(`${label || "isNan"}: expected NaN, got ${actual}`);
    },
    async throws(fn, label = "") {
      checks += 1;
      try {
        await fn();
        fail(`${label || "throws"}: expected function to throw`);
      } catch {
        // expected
      }
    },
  };
  try {
    await fn(t);
  } catch (error) {
    failures.push(`unexpected error: ${error && error.stack ? error.stack : error}`);
  }
  if (failures.length) {
    console.error(`FAIL ${name} (${checks} checks, ${failures.length} failures)`);
    for (const failure of failures) console.error(" -", failure);
    process.exitCode = 1;
  } else {
    console.log(`PASS ${name} (${checks} checks)`);
  }
}
