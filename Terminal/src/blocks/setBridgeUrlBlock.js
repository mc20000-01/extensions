export function setBridgeUrlBlock(args) {
  bridgeUrl = Cast.toString(args.URL) || DEFAULT_BRIDGE_URL;
}
