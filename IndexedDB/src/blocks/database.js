export function openDatabase(args) {
  return idbGuard(() => idbOpen(args.NAME, args.VERSION));
}

export function deleteDatabase(args) {
  return idbGuard(() => idbDeleteDatabase(args.NAME));
}

export function closeDatabase() {
  return idbGuard(() => {
    idbClose();
    return "";
  });
}

export function databaseInfo() {
  return idbGuard(() => idbDatabaseInfo(), "{}");
}

export function databaseName() {
  return idbGuard(() => (db ? db.name : ""));
}

export function databaseVersion() {
  return idbGuard(() => (db ? db.version : 0), 0);
}

export function databaseOpen() {
  return !!db;
}

export function listDatabases() {
  return idbGuard(() => idbListDatabases(), "[]");
}

export function indexedDBSupported() {
  return !!idb;
}

export function indexedDBLastError() {
  return lastError;
}

export function indexedDBLastKey() {
  return lastKey;
}

export function clearIndexedDBError() {
  lastError = "";
  return "";
}
