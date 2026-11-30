export function setUIValue(args) {
  const key = String(args.ID);
  const item = elements.get(key);
  if (item) applyValue(item, args.VALUE);
  else values.set(key, args.VALUE);
}
