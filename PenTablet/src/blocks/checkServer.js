export async function checkServer(args) {
  await probeServer(Cast.toString(args.URL));
}
