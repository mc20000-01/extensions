export function last(args) {
  const rec = timers.get(String(args.NAME));
  if (!rec || !rec.hasLast) return 0;
  return rec.last * factor(args.UNIT);
}
