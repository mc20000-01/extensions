export function setBridgeUrlBlock(args) {
  let url = Cast.toString(args.URL).trim();
  if (url && !url.includes("://")) url = `${BRIDGE_SCHEME}://${url}`;
  bridgeUrl = url || DEFAULT_BRIDGE_URL;
}
