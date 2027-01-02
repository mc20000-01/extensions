export function searchStore(args) {
  return idbGuard(() => idbSearch(args.STORE, args.TEXT, false, false), "[]");
}

export function searchEntries(args) {
  return idbGuard(() => idbSearch(args.STORE, args.TEXT, true, false), "[]");
}

export function searchStoreLimit(args) {
  return idbGuard(
    () => idbSearch(args.STORE, args.TEXT, false, args.LIMIT),
    "[]",
  );
}

export function searchEntriesLimit(args) {
  return idbGuard(
    () => idbSearch(args.STORE, args.TEXT, true, args.LIMIT),
    "[]",
  );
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

export function searchFieldLimit(args) {
  return idbGuard(
    () =>
      idbSearchField(
        args.STORE,
        args.FIELD,
        args.MATCH,
        args.VALUE,
        false,
        args.LIMIT,
      ),
    "[]",
  );
}

export function searchFieldEntriesLimit(args) {
  return idbGuard(
    () =>
      idbSearchField(
        args.STORE,
        args.FIELD,
        args.MATCH,
        args.VALUE,
        true,
        args.LIMIT,
      ),
    "[]",
  );
}
