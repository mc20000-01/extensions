export function createStore(args) {
  return idbGuard(() => idbCreateStore(args.STORE, args.KEYPATH, args.AUTOINC));
}

export function deleteStore(args) {
  return idbGuard(() => idbDeleteStore(args.STORE));
}

export function clearStore(args) {
  return idbGuard(() => idbClearStore(args.STORE));
}

export function listStores() {
  return idbGuard(() => idbListStores(), "[]");
}

export function storeExists(args) {
  return idbGuard(() => {
    const database = idbRequire();
    const name = String(args.STORE ?? "").trim();
    return !!name && database.objectStoreNames.contains(name);
  }, false);
}

export function storeInfo(args) {
  return idbGuard(() => idbStoreInfo(args.STORE), "{}");
}
