export function hidePanel(args) {
  const key = String(args.ID);
  const el = panels.get(key);
  if (el) el.remove();
  panels.delete(key);
}
