export function setup() {
  // one record per timer so start/elapsed/pause/resume reuse the same object
  const timers = new Map(); // name -> { t0, acc, running, last, hasLast }
  const nowMs = performance.now.bind(performance);

  // factors from milliseconds. Accept symbols, abbreviations and full names.
  const PER_MS = Object.assign(Object.create(null), {
    s: 1e-3,
    sec: 1e-3,
    secs: 1e-3,
    second: 1e-3,
    seconds: 1e-3,
    ms: 1,
    msec: 1,
    msecs: 1,
    millisecond: 1,
    milliseconds: 1,
    us: 1e3,
    usec: 1e3,
    usecs: 1e3,
    microsecond: 1e3,
    microseconds: 1e3,
    "\u00b5s": 1e3,
    "\u03bcs": 1e3,
    ns: 1e6,
    nsec: 1e6,
    nsecs: 1e6,
    nanosecond: 1e6,
    nanoseconds: 1e6,
  });
  // cache normalized aliases, but keep it bounded and never cache unknown keys
  const factorCache = new Map(Object.entries(PER_MS));
  const factor = (unit) => {
    if (unit === undefined || unit === null) return 1;
    if (typeof unit === "string") {
      const hit = factorCache.get(unit);
      if (hit !== undefined) return hit;
      const key = unit.trim().toLowerCase();
      const cached = factorCache.get(key);
      if (cached !== undefined) return cached;
      const f = PER_MS[key];
      if (f === undefined) return 1;
      if (factorCache.size < 256) factorCache.set(key, f);
      return f;
    }
    const key = String(unit).trim().toLowerCase();
    const f = PER_MS[key];
    return f === undefined ? 1 : f;
  };

  const recOf = (name) => {
    let rec = timers.get(name);
    if (!rec) {
      rec = { t0: 0, acc: 0, running: false, last: 0, hasLast: false };
      timers.set(name, rec);
    }
    return rec;
  };
  const elapsedMs = (rec) => {
    if (rec.running) {
      const ms = rec.acc + (nowMs() - rec.t0);
      return ms < 0 ? 0 : ms;
    }
    return rec.acc;
  };
  // auto-pick a readable unit and keep three decimals
  const formatMs = (ms) => {
    if (!Number.isFinite(ms)) return String(ms);
    const a = Math.abs(ms);
    if (a === 0) return "0 ns";
    let value;
    let unit;
    if (a < 1e-3) {
      value = ms * 1e6;
      unit = "ns";
    } else if (a < 1) {
      value = ms * 1e3;
      unit = "µs";
    } else if (a < 1000) {
      value = ms;
      unit = "ms";
    } else {
      value = ms / 1e3;
      unit = "s";
    }
    return value.toFixed(3) + " " + unit;
  };
}
