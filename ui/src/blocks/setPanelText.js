export function setPanelText(args) {
  const el = panels.get(String(args.ID));
  if (el) el.textContent = String(args.TEXT ?? "");
}
