export function uiChanged(args) {
  const key = String(args.ID);
  if (!events.has(key)) return false;
  events.delete(key);
  return true;
}
