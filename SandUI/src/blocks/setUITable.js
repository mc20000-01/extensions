export function setUITable(args) {
  const item = elements.get(String(args.ID));
  if (item) setOptions(item, args.ROWS);
}
