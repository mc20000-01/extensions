export function pauseTimer(args) {
  const rec = timers.get(String(args.NAME));
  if (!rec || !rec.running) return;
  rec.acc += nowMs() - rec.t0;
  if (rec.acc < 0) rec.acc = 0;
  rec.running = false;
}
