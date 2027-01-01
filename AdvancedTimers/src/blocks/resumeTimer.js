export function resumeTimer(args) {
  const rec = timers.get(String(args.NAME));
  if (!rec || rec.running) return;
  rec.t0 = nowMs();
  rec.running = true;
}
