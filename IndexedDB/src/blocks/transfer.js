export function exportStore(args) {
  return idbGuard(() => idbExportStore(args.STORE), "[]");
}

export function importStore(args) {
  return idbGuard(() =>
    idbImportStore(args.STORE, args.DATA, args.MODE),
  );
}

export function exportDatabase() {
  return idbGuard(() => idbExportDatabase(), "{}");
}

export function importDatabase(args) {
  return idbGuard(() => idbImportDatabase(args.DATA, args.NAME));
}
