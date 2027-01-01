export function lastText(args) {
  const rec = timers.get(String(args.NAME));
  return formatMs(rec && rec.hasLast ? rec.last : 0);
}
