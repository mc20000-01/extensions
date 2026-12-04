export function setTimeoutBlock(args) {
  const ms = Cast.toNumber(args.MS);
  timeoutMs = Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_TIMEOUT_MS) : 0;
}
