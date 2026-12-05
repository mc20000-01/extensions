export function setPanelText(args) {
  const item = elements.get(String(args.ID));
  if (item) item.el.textContent = String(args.TEXT ?? "");
}
