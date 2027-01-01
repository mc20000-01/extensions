export function isRunning(args) {
  const rec = timers.get(String(args.NAME));
  return Boolean(rec && rec.running);
}
