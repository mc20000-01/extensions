export function panelClicked(args) {
  const key = String(args.ID);
  if (!clicked.has(key)) return false;
  clicked.delete(key);
  return true;
}
