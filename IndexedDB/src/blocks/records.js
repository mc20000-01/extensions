export function putRecord(args) {
  return idbGuard(() => idbWriteRecord("put", args.VALUE, args.KEY, args.STORE));
}

export function addRecord(args) {
  return idbGuard(() => idbWriteRecord("add", args.VALUE, args.KEY, args.STORE));
}

export function getRecord(args) {
  return idbGuard(() => idbGetRecord(args.KEY, args.STORE));
}

export function getAllRecords(args) {
  return idbGuard(() => idbGetAllRecords(args.STORE), "[]");
}

export function getAllKeys(args) {
  return idbGuard(() => idbGetAllKeys(args.STORE), "[]");
}

export function getAllEntries(args) {
  return idbGuard(() => idbGetAllEntries(args.STORE), "[]");
}

export function deleteRecord(args) {
  return idbGuard(() => idbDeleteRecord(args.KEY, args.STORE));
}

export function recordExists(args) {
  return idbGuard(() => idbRecordExists(args.KEY, args.STORE), false);
}

export function countRecords(args) {
  return idbGuard(() => idbCountRecords(args.STORE), 0);
}

export function countRecordsInRange(args) {
  return idbGuard(
    () => idbCountRecordsInRange(args.STORE, args.LOW, args.HIGH, args.BOUNDS),
    0,
  );
}

export function getRecordsInRange(args) {
  return idbGuard(
    () => idbGetRecordsInRange(args.STORE, args.LOW, args.HIGH, args.BOUNDS),
    "[]",
  );
}
