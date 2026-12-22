export function deleteTimer(args) {
  const name = String(args.NAME);
  starts.delete(name);
  lasts.delete(name);
  return "";
}
