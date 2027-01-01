export function getRecordByIndex(args) {
  return idbGuard(
    () => idbGetRecordByIndex(args.STORE, args.INDEX, args.VALUE),
  );
}

export function getAllRecordsByIndex(args) {
  return idbGuard(
    () => idbGetAllRecordsByIndex(args.STORE, args.INDEX, args.VALUE),
    "[]",
  );
}

export function getKeyByIndex(args) {
  return idbGuard(
    () => idbGetKeyByIndex(args.STORE, args.INDEX, args.VALUE),
  );
}

export function getRecordsByIndexRange(args) {
  return idbGuard(
    () =>
      idbGetRecordsByIndexRange(
        args.STORE,
        args.INDEX,
        args.LOW,
        args.HIGH,
        args.BOUNDS,
      ),
    "[]",
  );
}
