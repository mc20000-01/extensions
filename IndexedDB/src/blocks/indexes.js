export function createIndex(args) {
  return idbGuard(() =>
    idbCreateIndex(
      args.INDEX,
      args.STORE,
      args.KEYPATH,
      args.UNIQUE,
      args.MULTIENTRY,
    ),
  );
}

export function deleteIndex(args) {
  return idbGuard(() => idbDeleteIndex(args.INDEX, args.STORE));
}

export function listIndexes(args) {
  return idbGuard(() => idbListIndexes(args.STORE), "[]");
}

export function indexExists(args) {
  return idbGuard(() => idbIndexExists(args.INDEX, args.STORE), false);
}

export function indexInfo(args) {
  return idbGuard(() => idbIndexInfo(args.INDEX, args.STORE), "{}");
}
