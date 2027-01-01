export function runTransaction(args) {
  return idbGuard(
    () => idbRunTransaction(args.MODE, args.STORES, args.OPS),
    "[]",
  );
}
