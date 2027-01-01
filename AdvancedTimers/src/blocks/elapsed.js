export function elapsed(args) {
  const rec = timers.get(String(args.NAME));
  if (!rec) return 0;
  return elapsedMs(rec) * factor(args.UNIT);
}
