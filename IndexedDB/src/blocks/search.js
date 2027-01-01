export function searchStore(args) {
  return idbGuard(() => idbSearch(args.STORE, args.TEXT, false, false), "[]");
}

export function searchEntries(args) {
  return idbGuard(() => idbSearch(args.STORE, args.TEXT, true, false), "[]");
}

export function searchField(args) {
  return idbGuard(
    () =>
      idbSearchField(args.STORE, args.FIELD, args.MATCH, args.VALUE, false),
    "[]",
  );
}

export function searchFieldEntries(args) {
  return idbGuard(
    () => idbSearchField(args.STORE, args.FIELD, args.MATCH, args.VALUE, true),
    "[]",
  );
}
