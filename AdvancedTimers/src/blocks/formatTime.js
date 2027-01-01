export function formatTime(args) {
  const value = Number(args.VALUE);
  if (!Number.isFinite(value)) return String(args.VALUE);
  return formatMs(value / factor(args.UNIT));
}
