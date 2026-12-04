export function setBridgeUrlBlock(args) {
  const url = Cast.toString(args.URL).trim();
  bridgeUrl = url || DEFAULT_BRIDGE_URL;
}
