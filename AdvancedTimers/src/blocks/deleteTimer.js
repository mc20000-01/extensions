export function deleteTimer(args) {
  timers.delete(String(args.NAME));
  return "";
}
