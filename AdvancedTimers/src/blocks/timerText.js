export function timerText(args) {
  const rec = timers.get(String(args.NAME));
  return formatMs(rec ? elapsedMs(rec) : 0);
}
