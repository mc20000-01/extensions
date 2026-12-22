export function setup() {
  const starts = new Map(); // name -> performance.now() at start
  const lasts = new Map(); // name -> ms of the last "time this" run
  const now = () => performance.now();

  // factors from milliseconds. Accept symbols, abbreviations and full names.
  const PER_MS = {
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
  };
  const conv = (ms, unit) => {
    const key = String(unit ?? "").trim().toLowerCase();
    return ms * (PER_MS[key] ?? 1);
  };
}
