export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("IndexedDB must run unsandboxed");
  }

  const idb = typeof globalThis.indexedDB !== "undefined" ? globalThis.indexedDB : null;
  const IDB_KEY_RANGE = typeof globalThis.IDBKeyRange !== "undefined" ? globalThis.IDBKeyRange : null;

  let db = null;
  let lastError = "";
  let lastKey = "";

  const cursorState = {
    active: false,
    store: "",
    direction: "next",
    low: undefined,
    high: undefined,
    lowOpen: false,
    highOpen: false,
    hasLast: false,
    lastKey: undefined,
    done: true,
    key: undefined,
    value: undefined,
  };

  const errText = (err) => {
    if (!err) return "";
    const name = err && err.name ? `${err.name}: ` : "";
    const message = err && err.message ? err.message : String(err);
    return `${name}${message}`;
  };

  const idbGuard = async (fn, fallback = "") => {
    lastError = "";
    try {
      return await fn();
    } catch (err) {
      lastError = errText(err);
      return fallback;
    }
  };

  const idbRequire = () => {
    if (!idb) throw new Error("IndexedDB is not supported in this browser");
    if (!db) throw new Error("no database is open; open an IndexedDB database first");
    return db;
  };

  const idbToBool = (value, fallback = false) => {
    if (typeof value === "boolean") return value;
    const text = String(value ?? "").trim().toLowerCase();
    if (["true", "1", "yes", "on", "y", "t"].includes(text)) return true;
    if (["false", "0", "no", "off", "n", "f", ""].includes(text)) return false;
    return fallback;
  };

  const idbParseKeyPath = (value) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    if (text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed) && parsed.every((part) => typeof part === "string")) {
          return parsed;
        }
      } catch {
        // use as a plain path below
      }
    }
    if (text.includes(",")) {
      const parts = text
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 1) return parts;
    }
    return text;
  };

  const idbParseValue = (value) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    if (!trimmed) return value;
    try {
      return JSON.parse(trimmed);
    } catch {
      return value;
    }
  };

  const idbParseKey = (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "number" || typeof parsed === "string" || Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // treat as a plain string key
    }
    return value;
  };

  const idbRawKey = (value) => {
    if (value === undefined || value === null) return undefined;
    return value;
  };

  const idbFormatValue = (value) => {
    if (value === undefined || value === null) return "";
    if (typeof value === "string") return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  };

  const idbFormatJSON = (value) => {
    try {
      return JSON.stringify(value === undefined ? null : value);
    } catch {
      return "null";
    }
  };

  const idbValueText = (value) => {
    if (value === undefined || value === null) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  };

  const idbStoreNames = (database) => Array.from(database.objectStoreNames || []);

  const idbStoreRequired = (database, storeArg) => {
    const name = String(storeArg ?? "").trim();
    if (!name) throw new Error("store name is empty");
    if (!database.objectStoreNames.contains(name)) {
      throw new Error(`store not found: ${name}`);
    }
    return name;
  };

  const idbSignals = (tx) => {
    let finish;
    let fail;
    const done = new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    done.catch(() => {});
    tx.oncomplete = () => finish();
    tx.onabort = () => fail(tx.error || new Error("transaction aborted"));
    tx.onerror = () => fail(tx.error || new Error("transaction failed"));
    return done;
  };

  const idbReq = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("request failed"));
    });

  const idbTx = async (stores, mode, fn) => {
    const database = idbRequire();
    const names = Array.isArray(stores) ? stores : [stores];
    for (const name of names) idbStoreRequired(database, name);
    const tx = database.transaction(names, mode);
    const done = idbSignals(tx);
    try {
      const result = await fn(tx);
      await done;
      return result;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // transaction may already be finished
      }
      throw err;
    }
  };

  const idbOpenRaw = (name, version) =>
    new Promise((resolve, reject) => {
      let request;
      try {
        request = version === undefined ? idb.open(name) : idb.open(name, version);
      } catch (err) {
        reject(err);
        return;
      }
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("could not open database"));
      request.onblocked = () =>
        reject(new Error("database open is blocked by another connection"));
    });

  const idbResetCursor = () => {
    cursorState.active = false;
    cursorState.store = "";
    cursorState.direction = "next";
    cursorState.low = undefined;
    cursorState.high = undefined;
    cursorState.lowOpen = false;
    cursorState.highOpen = false;
    cursorState.hasLast = false;
    cursorState.lastKey = undefined;
    cursorState.done = true;
    cursorState.key = undefined;
    cursorState.value = undefined;
  };

  const idbWatch = (opened) => {
    opened.onversionchange = () => {
      try {
        opened.close();
      } catch {
        // ignore
      }
      if (db === opened) {
        db = null;
        idbResetCursor();
      }
    };
    return opened;
  };

  const idbClose = () => {
    if (db) {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
    db = null;
    idbResetCursor();
  };

  const idbOpen = async (nameArg, versionArg) => {
    if (!idb) throw new Error("IndexedDB is not supported in this browser");
    const name = String(nameArg ?? "").trim();
    if (!name) throw new Error("database name is empty");
    const rawVersion = Number(versionArg);
    const version =
      Number.isFinite(rawVersion) && rawVersion > 0 ? Math.floor(rawVersion) : undefined;
    idbClose();
    const opened = await idbOpenRaw(name, version);
    db = idbWatch(opened);
    return "";
  };

  const idbDeleteRaw = (name) =>
    new Promise((resolve, reject) => {
      let request;
      try {
        request = idb.deleteDatabase(name);
      } catch (err) {
        reject(err);
        return;
      }
      request.onsuccess = () => resolve();
      request.onerror = () =>
        reject(request.error || new Error("could not delete database"));
      request.onblocked = () =>
        reject(new Error("database delete is blocked by another connection"));
    });

  const idbDeleteDatabase = async (nameArg) => {
    if (!idb) throw new Error("IndexedDB is not supported in this browser");
    const name = String(nameArg ?? "").trim();
    if (!name) throw new Error("database name is empty");
    if (db && db.name === name) idbClose();
    await idbDeleteRaw(name);
    return "";
  };

  const idbDatabaseInfo = () => {
    if (!db) return idbFormatJSON({ open: false, name: "", version: 0, stores: [] });
    return idbFormatJSON({
      open: true,
      name: db.name,
      version: db.version,
      stores: idbStoreNames(db),
    });
  };

  const idbListDatabases = async () => {
    if (!idb) throw new Error("IndexedDB is not supported in this browser");
    if (typeof idb.databases !== "function") {
      throw new Error("listing databases is not supported in this browser");
    }
    const list = await idb.databases();
    return idbFormatJSON(
      (list || []).map((info) => ({ name: info.name, version: info.version })),
    );
  };

  const idbUpgrade = async (mutate) => {
    const database = idbRequire();
    const name = database.name;
    const nextVersion = database.version + 1;
    try {
      database.close();
    } catch {
      // ignore
    }
    db = null;
    idbResetCursor();

    try {
      const opened = await new Promise((resolve, reject) => {
        let failure = null;
        let request;
        try {
          request = idb.open(name, nextVersion);
        } catch (err) {
          reject(err);
          return;
        }
        request.onupgradeneeded = () => {
          try {
            mutate(request.result, request.transaction);
          } catch (err) {
            failure = err;
            try {
              request.transaction.abort();
            } catch {
              // ignore
            }
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(failure || request.error || new Error("database upgrade failed"));
        request.onblocked = () =>
          reject(failure || new Error("database upgrade is blocked by another connection"));
      });
      db = idbWatch(opened);
      return opened;
    } catch (err) {
      try {
        const reopened = await idbOpenRaw(name);
        db = idbWatch(reopened);
      } catch {
        // leave the database closed
      }
      throw err;
    }
  };

  const idbCreateStore = async (storeArg, keyPathArg, autoArg) => {
    const database = idbRequire();
    const name = String(storeArg ?? "").trim();
    if (!name) throw new Error("store name is empty");
    if (database.objectStoreNames.contains(name)) {
      throw new Error(`store already exists: ${name}`);
    }
    const keyPath = idbParseKeyPath(keyPathArg);
    const autoIncrement = idbToBool(autoArg, false);
    if (autoIncrement && Array.isArray(keyPath)) {
      throw new Error("auto increment cannot be used with a compound key path");
    }
    await idbUpgrade((upgradeDb) => {
      const options = { autoIncrement };
      if (keyPath !== null) options.keyPath = keyPath;
      upgradeDb.createObjectStore(name, options);
    });
    return "";
  };

  const idbDeleteStore = async (storeArg) => {
    const database = idbRequire();
    const name = idbStoreRequired(database, storeArg);
    await idbUpgrade((upgradeDb) => {
      upgradeDb.deleteObjectStore(name);
    });
    if (cursorState.store === name) idbResetCursor();
    return "";
  };

  const idbClearStore = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    await idbTx(storeName, "readwrite", async (tx) => {
      return idbReq(tx.objectStore(storeName).clear());
    });
    return "";
  };

  const idbListStores = () => idbFormatJSON(idbStoreNames(idbRequire()));

  const idbStoreInfo = async (storeArg) => {
    const database = idbRequire();
    const name = idbStoreRequired(database, storeArg);
    const tx = database.transaction(name, "readonly");
    const store = tx.objectStore(name);
    const indexes = Array.from(store.indexNames || []).map((indexName) => {
      const index = store.index(indexName);
      return {
        name: indexName,
        keyPath: index.keyPath,
        unique: index.unique,
        multiEntry: index.multiEntry,
      };
    });
    return idbFormatJSON({
      name,
      keyPath: store.keyPath,
      autoIncrement: store.autoIncrement,
      indexes,
    });
  };

  const idbIndexRequired = (store, indexArg) => {
    const name = String(indexArg ?? "").trim();
    if (!name) throw new Error("index name is empty");
    if (!store.indexNames.contains(name)) {
      throw new Error(`index not found: ${name}`);
    }
    return name;
  };

  const idbCreateIndex = async (indexArg, storeArg, keyPathArg, uniqueArg, multiArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const indexName = String(indexArg ?? "").trim();
    if (!indexName) throw new Error("index name is empty");
    const keyPath = idbParseKeyPath(keyPathArg);
    if (keyPath === null) throw new Error("index key path is empty");
    const checkTx = database.transaction(storeName, "readonly");
    const checkStore = checkTx.objectStore(storeName);
    if (checkStore.indexNames.contains(indexName)) {
      throw new Error(`index already exists: ${indexName}`);
    }
    const unique = idbToBool(uniqueArg, false);
    const multiEntry = idbToBool(multiArg, false);
    await idbUpgrade((upgradeDb, upgradeTx) => {
      const store = upgradeTx.objectStore(storeName);
      store.createIndex(indexName, keyPath, { unique, multiEntry });
    });
    return "";
  };

  const idbDeleteIndex = async (indexArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const indexName = String(indexArg ?? "").trim();
    if (!indexName) throw new Error("index name is empty");
    const checkTx = database.transaction(storeName, "readonly");
    const checkStore = checkTx.objectStore(storeName);
    idbIndexRequired(checkStore, indexName);
    await idbUpgrade((upgradeDb, upgradeTx) => {
      upgradeTx.objectStore(storeName).deleteIndex(indexName);
    });
    return "";
  };

  const idbListIndexes = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const tx = database.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    return idbFormatJSON(Array.from(store.indexNames || []));
  };

  const idbIndexExists = async (indexArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const indexName = String(indexArg ?? "").trim();
    if (!indexName) return false;
    const tx = database.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    return store.indexNames.contains(indexName);
  };

  const idbIndexInfo = async (indexArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const tx = database.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const indexName = idbIndexRequired(store, indexArg);
    const index = store.index(indexName);
    return idbFormatJSON({
      name: indexName,
      keyPath: index.keyPath,
      unique: index.unique,
      multiEntry: index.multiEntry,
    });
  };

  const idbSearchLimit = (value) => {
    if (value === undefined || value === null || value === "") return 0;
    const number = Math.floor(Number(value));
    return Number.isFinite(number) && number > 0 ? number : 0;
  };

  const idbCollectMatches = (source, query, accept, entriesOnly, limit = 0) =>
    new Promise((resolve, reject) => {
      const out = [];
      let request;
      try {
        request = source.openCursor(query === undefined ? null : query);
      } catch (err) {
        reject(err);
        return;
      }
      request.onerror = () => reject(request.error || new Error("cursor request failed"));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        const entry = { key: cursor.primaryKey, value: cursor.value };
        if (accept(entry)) out.push(entriesOnly ? entry : entry.value);
        if (limit > 0 && out.length >= limit) {
          resolve(out);
          return;
        }
        try {
          cursor.continue();
        } catch (err) {
          reject(err);
        }
      };
    });

  const idbCollectEntries = (source) =>
    new Promise((resolve, reject) => {
      const out = [];
      let request;
      try {
        request = source.openCursor();
      } catch (err) {
        reject(err);
        return;
      }
      request.onerror = () => reject(request.error || new Error("cursor request failed"));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        out.push({ key: cursor.primaryKey, value: cursor.value });
        try {
          cursor.continue();
        } catch (err) {
          reject(err);
        }
      };
    });

  const idbQueryEntries = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    return idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      return idbCollectEntries(store);
    });
  };

  const idbWriteRecord = async (mode, valueArg, keyArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const value = idbParseValue(valueArg);
    const key = idbParseKey(keyArg);
    const writtenKey = await idbTx(storeName, "readwrite", async (tx) => {
      const store = tx.objectStore(storeName);
      const hasKeyPath = !(
        store.keyPath === null ||
        store.keyPath === undefined ||
        store.keyPath === ""
      );
      let request;
      if (hasKeyPath || key === undefined) {
        request = store[mode](value);
      } else {
        request = store[mode](value, key);
      }
      return idbReq(request);
    });
    lastKey = writtenKey === undefined ? "" : idbFormatValue(writtenKey);
    return "";
  };

  const idbGetRecord = async (keyArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(keyArg);
    if (key === undefined) throw new Error("key is empty");
    const value = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      return idbReq(store.get(key));
    });
    return idbFormatValue(value);
  };

  const idbGetAll = async (source, query) => {
    return idbReq(source.getAll(query));
  };

  const idbGetAllRecords = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const values = await idbTx(storeName, "readonly", async (tx) => {
      return idbGetAll(tx.objectStore(storeName), undefined);
    });
    return idbFormatJSON(values);
  };

  const idbGetAllKeys = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const keys = await idbTx(storeName, "readonly", async (tx) => {
      return idbReq(tx.objectStore(storeName).getAllKeys());
    });
    return idbFormatJSON(keys);
  };

  const idbGetAllEntries = async (storeArg) => {
    return idbFormatJSON(await idbQueryEntries(storeArg));
  };

  const idbDeleteRecord = async (keyArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(keyArg);
    if (key === undefined) throw new Error("key is empty");
    await idbTx(storeName, "readwrite", async (tx) => {
      return idbReq(tx.objectStore(storeName).delete(key));
    });
    return "";
  };

  const idbRecordExists = async (keyArg, storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(keyArg);
    if (key === undefined) throw new Error("key is empty");
    const count = await idbTx(storeName, "readonly", async (tx) => {
      return idbReq(tx.objectStore(storeName).count(key));
    });
    return count > 0;
  };

  const idbCountRecords = async (storeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    return idbTx(storeName, "readonly", async (tx) => {
      return idbReq(tx.objectStore(storeName).count());
    });
  };

  const idbCountRecordsInRange = async (storeArg, lowArg, highArg, boundArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const range = idbRange(lowArg, highArg, boundArg);
    return idbTx(storeName, "readonly", async (tx) => {
      return idbReq(tx.objectStore(storeName).count(range));
    });
  };

  const idbGetRecordsInRange = async (storeArg, lowArg, highArg, boundArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const range = idbRange(lowArg, highArg, boundArg);
    const values = await idbTx(storeName, "readonly", async (tx) => {
      return idbGetAll(tx.objectStore(storeName), range);
    });
    return idbFormatJSON(values);
  };

  const idbGetRecordByIndex = async (storeArg, indexArg, valueArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(valueArg);
    if (key === undefined) throw new Error("index value is empty");
    const value = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const indexName = idbIndexRequired(store, indexArg);
      return idbReq(store.index(indexName).get(key));
    });
    return idbFormatValue(value);
  };

  const idbGetAllRecordsByIndex = async (storeArg, indexArg, valueArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(valueArg);
    if (key === undefined) throw new Error("index value is empty");
    const values = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const indexName = idbIndexRequired(store, indexArg);
      return idbGetAll(store.index(indexName), key);
    });
    return idbFormatJSON(values);
  };

  const idbGetKeyByIndex = async (storeArg, indexArg, valueArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const key = idbParseKey(valueArg);
    if (key === undefined) throw new Error("index value is empty");
    const primaryKey = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const indexName = idbIndexRequired(store, indexArg);
      return idbReq(store.index(indexName).getKey(key));
    });
    return idbFormatValue(primaryKey);
  };

  const idbGetRecordsByIndexRange = async (
    storeArg,
    indexArg,
    lowArg,
    highArg,
    boundArg,
  ) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const range = idbRange(lowArg, highArg, boundArg);
    const values = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const indexName = idbIndexRequired(store, indexArg);
      return idbGetAll(store.index(indexName), range);
    });
    return idbFormatJSON(values);
  };

  const idbBoundFlags = (boundArg) => {
    const mode = String(boundArg ?? "closed")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    const bothOpen = mode === "open" || mode === "bothopen" || mode === "exclusive";
    return {
      lowOpen: bothOpen || mode === "loweropen" || mode === "lowopen",
      highOpen: bothOpen || mode === "upperopen" || mode === "highopen",
    };
  };

  const idbRange = (lowArg, highArg, boundArg) => {
    const low = idbParseKey(lowArg);
    const high = idbParseKey(highArg);
    const hasLow = low !== undefined;
    const hasHigh = high !== undefined;
    if (!hasLow && !hasHigh) return undefined;
    if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
    const flags = idbBoundFlags(boundArg);
    if (hasLow && hasHigh) {
      return IDB_KEY_RANGE.bound(low, high, flags.lowOpen, flags.highOpen);
    }
    if (hasLow) return IDB_KEY_RANGE.lowerBound(low, flags.lowOpen);
    return IDB_KEY_RANGE.upperBound(high, flags.highOpen);
  };

  const idbPathCache = new Map();
  const idbParseFieldPath = (fieldPath) => {
    const raw = String(fieldPath ?? "").trim();
    if (!raw) return null;
    let parts = idbPathCache.get(raw);
    if (!parts) {
      parts = raw
        .replace(/\[["']?([^\]"']+)["']?\]/g, ".$1")
        .split(".")
        .map((part) => part.trim())
        .filter(Boolean);
      if (idbPathCache.size > 512) idbPathCache.clear();
      idbPathCache.set(raw, parts);
    }
    return parts;
  };

  const idbGetFieldParts = (record, parts) => {
    if (!parts) return record;
    let current = record;
    for (let i = 0; i < parts.length; i++) {
      if (current === undefined || current === null) return undefined;
      current = current[parts[i]];
    }
    return current;
  };

  const idbGetField = (record, fieldPath) =>
    idbGetFieldParts(record, idbParseFieldPath(fieldPath));

  const idbPrepareFieldMatcher = (matchArg, valueArg) => {
    const match = String(matchArg ?? "contains")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    const rawValue = String(valueArg ?? "");
    const target = idbParseValue(rawValue);
    if (match === "exists") {
      return (fieldValue) => fieldValue !== undefined && fieldValue !== null;
    }
    if (match === "regex" || match === "matchesregex") {
      const regex = new RegExp(rawValue, "i");
      return (fieldValue) => regex.test(idbValueText(fieldValue));
    }
    if (match === "equals") {
      if (target !== null && typeof target === "object") {
        const targetText = idbValueText(target);
        return (fieldValue) => idbValueText(fieldValue) === targetText;
      }
      return (fieldValue) =>
        fieldValue === target || idbValueText(fieldValue) === rawValue;
    }
    if (
      match === "greaterthan" ||
      match === "gt" ||
      match === "lessthan" ||
      match === "lt"
    ) {
      const numericTarget =
        typeof target === "number" || !Number.isNaN(Number(rawValue));
      const targetNumber = Number(target);
      const targetText = idbValueText(target).toLowerCase();
      const hasTarget = rawValue.trim() !== "";
      const greater = match === "greaterthan" || match === "gt";
      return (fieldValue) => {
        if (fieldValue === undefined || fieldValue === null) return false;
        const numericField =
          typeof fieldValue === "number" || !Number.isNaN(Number(fieldValue));
        let left;
        let right;
        if (numericField && numericTarget && hasTarget) {
          left = Number(fieldValue);
          right = targetNumber;
        } else {
          left = idbValueText(fieldValue).toLowerCase();
          right = targetText;
        }
        return greater ? left > right : left < right;
      };
    }
    const needle = idbValueText(target).toLowerCase();
    if (match === "startswith") {
      return (fieldValue) =>
        idbValueText(fieldValue).toLowerCase().startsWith(needle);
    }
    if (match === "endswith") {
      return (fieldValue) =>
        idbValueText(fieldValue).toLowerCase().endsWith(needle);
    }
    return (fieldValue) =>
      idbValueText(fieldValue).toLowerCase().includes(needle);
  };

  const idbKeyPathParts = (keyPath) => {
    if (Array.isArray(keyPath)) return keyPath.map((part) => String(part));
    if (typeof keyPath === "string" && keyPath) return idbParseFieldPath(keyPath);
    return null;
  };

  const idbSamePath = (left, right) => {
    if (!left || !right || left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return false;
    }
    return true;
  };

  const idbIndexedSource = (store, parts) => {
    if (!parts || !parts.length) return null;
    if (idbSamePath(idbKeyPathParts(store.keyPath), parts)) {
      return { source: store, storeKey: true };
    }
    const names = Array.from(store.indexNames || []);
    for (const name of names) {
      const index = store.index(name);
      if (index.multiEntry) continue;
      if (idbSamePath(idbKeyPathParts(index.keyPath), parts)) {
        return { source: index, storeKey: false };
      }
    }
    return null;
  };

  const idbPrimaryKeyToken = (key) => {
    if (key === null || typeof key !== "object") return typeof key + ":" + String(key);
    try {
      return "object:" + JSON.stringify(key);
    } catch {
      return "object:" + String(key);
    }
  };

  const idbSortByPrimaryKey = (entries) => {
    entries.sort((left, right) => idbCompareKeys(left.key, right.key));
    return entries;
  };

  const idbSearch = async (storeArg, textArg, entriesOnly, limitArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const needle = String(textArg ?? "").trim().toLowerCase();
    const limit = idbSearchLimit(limitArg);
    const matches = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      return idbCollectMatches(
        store,
        undefined,
        ({ key, value }) => {
          if (!needle) return true;
          return (
            idbValueText(value).toLowerCase().includes(needle) ||
            idbValueText(key).toLowerCase().includes(needle)
          );
        },
        entriesOnly,
        limit,
      );
    });
    return idbFormatJSON(matches);
  };

  const idbSearchField = async (
    storeArg,
    fieldArg,
    matchArg,
    valueArg,
    entriesOnly,
    limitArg,
  ) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const parts = idbParseFieldPath(fieldArg);
    const matchesField = idbPrepareFieldMatcher(matchArg, valueArg);
    const limit = idbSearchLimit(limitArg);
    const match = String(matchArg ?? "contains")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    const rawValue = String(valueArg ?? "");
    const target = idbParseValue(rawValue);
    const wanted = rawValue.trim();
    const matches = await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const indexed = idbIndexedSource(store, parts);
      if (indexed) {
        if (
          match === "equals" &&
          rawValue !== "" &&
          (typeof target === "string" ||
            (typeof target === "number" && Number.isFinite(target)))
        ) {
          const keys = [target];
          if (rawValue !== target) keys.push(rawValue);
          const seenKeys = new Set();
          const seenPrimary = new Set();
          const found = [];
          for (const key of keys) {
            const token = idbPrimaryKeyToken(key);
            if (seenKeys.has(token)) continue;
            seenKeys.add(token);
            const batch = await idbCollectMatches(
              indexed.source,
              key,
              ({ value }) => matchesField(idbGetFieldParts(value, parts)),
              true,
            );
            for (const entry of batch) {
              const primary = idbPrimaryKeyToken(entry.key);
              if (seenPrimary.has(primary)) continue;
              seenPrimary.add(primary);
              found.push(entry);
            }
          }
          idbSortByPrimaryKey(found);
          const sliced = limit > 0 ? found.slice(0, limit) : found;
          return entriesOnly ? sliced : sliced.map((entry) => entry.value);
        }
        if (
          (match === "greaterthan" || match === "gt") &&
          wanted !== "" &&
          (typeof target === "number" || !Number.isNaN(Number(rawValue))) &&
          Number.isFinite(Number(target)) &&
          IDB_KEY_RANGE &&
          typeof IDB_KEY_RANGE.lowerBound === "function"
        ) {
          const range = IDB_KEY_RANGE.lowerBound(Number(target), true);
          const found = await idbCollectMatches(
            indexed.source,
            range,
            ({ value }) => matchesField(idbGetFieldParts(value, parts)),
            true,
          );
          idbSortByPrimaryKey(found);
          const sliced = limit > 0 ? found.slice(0, limit) : found;
          return entriesOnly ? sliced : sliced.map((entry) => entry.value);
        }
      }
      return idbCollectMatches(
        store,
        undefined,
        ({ value }) => matchesField(idbGetFieldParts(value, parts)),
        entriesOnly,
        limit,
      );
    });
    return idbFormatJSON(matches);
  };

  const idbOpenCursor = async (
    storeArg,
    directionArg,
    lowArg,
    highArg,
    boundArg,
  ) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const directionText = String(directionArg ?? "next")
      .trim()
      .toLowerCase();
    const direction = ["prev", "previous", "backward", "reverse"].includes(directionText)
      ? "prev"
      : "next";
    idbRange(lowArg, highArg, boundArg);
    const flags = idbBoundFlags(boundArg);
    idbResetCursor();
    cursorState.active = true;
    cursorState.store = storeName;
    cursorState.direction = direction;
    cursorState.low = idbParseKey(lowArg);
    cursorState.high = idbParseKey(highArg);
    cursorState.lowOpen = flags.lowOpen;
    cursorState.highOpen = flags.highOpen;
    cursorState.done = false;
    try {
      await idbCursorAdvance();
    } catch (err) {
      idbResetCursor();
      throw err;
    }
    return "";
  };

  const idbCompareKeys = (left, right) => {
    if (idb && typeof idb.cmp === "function") return idb.cmp(left, right);
    if (left === right) return 0;
    return left < right ? -1 : 1;
  };

  const idbCursorAdvance = async () => {
    const database = idbRequire();
    if (!cursorState.active) throw new Error("no cursor is open");
    if (cursorState.done) return "";
    const storeName = idbStoreRequired(database, cursorState.store);
    const direction = cursorState.direction;
    if (cursorState.hasLast) {
      if (direction === "prev") {
        if (
          cursorState.low !== undefined &&
          idbCompareKeys(cursorState.lastKey, cursorState.low) <= 0
        ) {
          cursorState.done = true;
          cursorState.key = undefined;
          cursorState.value = undefined;
          return "";
        }
      } else if (
        cursorState.high !== undefined &&
        idbCompareKeys(cursorState.lastKey, cursorState.high) >= 0
      ) {
        cursorState.done = true;
        cursorState.key = undefined;
        cursorState.value = undefined;
        return "";
      }
    }
    let range;
    if (direction === "prev") {
      const upper = cursorState.hasLast ? cursorState.lastKey : cursorState.high;
      const upperOpen = cursorState.hasLast ? true : cursorState.highOpen;
      const lower = cursorState.low;
      if (lower !== undefined && upper !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.bound(lower, upper, cursorState.lowOpen, upperOpen);
      } else if (upper !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.upperBound(upper, upperOpen);
      } else if (lower !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.lowerBound(lower, cursorState.lowOpen);
      }
    } else {
      const lower = cursorState.hasLast ? cursorState.lastKey : cursorState.low;
      const lowerOpen = cursorState.hasLast ? true : cursorState.lowOpen;
      const upper = cursorState.high;
      if (lower !== undefined && upper !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.bound(lower, upper, lowerOpen, cursorState.highOpen);
      } else if (lower !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.lowerBound(lower, lowerOpen);
      } else if (upper !== undefined) {
        if (!IDB_KEY_RANGE) throw new Error("IndexedDB key ranges are not supported");
        range = IDB_KEY_RANGE.upperBound(upper, cursorState.highOpen);
      }
    }
    await idbTx(storeName, "readonly", async (tx) => {
      const store = tx.objectStore(storeName);
      const request = store.openCursor(range === undefined ? null : range, direction);
      const cursor = await idbReq(request);
      if (!cursor) {
        cursorState.done = true;
        cursorState.key = undefined;
        cursorState.value = undefined;
        return;
      }
      cursorState.done = false;
      cursorState.hasLast = true;
      cursorState.lastKey = cursor.primaryKey;
      cursorState.key = cursor.primaryKey;
      cursorState.value = cursor.value;
    });
    return "";
  };

  const idbCursorNext = async () => {
    if (!cursorState.active) throw new Error("no cursor is open");
    return idbCursorAdvance();
  };

  const idbCursorDelete = async () => {
    const database = idbRequire();
    if (!cursorState.active || cursorState.done) {
      throw new Error("cursor has no record");
    }
    const storeName = idbStoreRequired(database, cursorState.store);
    const key = cursorState.lastKey;
    if (key === undefined) throw new Error("cursor has no key");
    await idbTx(storeName, "readwrite", async (tx) => {
      return idbReq(tx.objectStore(storeName).delete(key));
    });
    return "";
  };

  const idbRunTransaction = async (modeArg, storesArg, opsArg) => {
    const database = idbRequire();
    const modeText = String(modeArg ?? "readonly")
      .trim()
      .toLowerCase();
    const mode = modeText.includes("write") ? "readwrite" : "readonly";
    const storesText = String(storesArg ?? "").trim();
    const names = storesText
      ? storesText
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean)
      : idbStoreNames(database);
    if (!names.length) throw new Error("no object stores in transaction");
    for (const name of names) idbStoreRequired(database, name);
    let ops;
    const opsText = String(opsArg ?? "[]").trim() || "[]";
    try {
      ops = JSON.parse(opsText);
    } catch {
      throw new Error("ops is not valid JSON");
    }
    if (!Array.isArray(ops)) throw new Error("ops must be a JSON array");

    return idbTx(names, mode, async (tx) => {
      const results = [];
      for (const raw of ops) {
        const op = raw && typeof raw === "object" ? raw : {};
        const kind = String(op.op ?? op.type ?? "")
          .trim()
          .toLowerCase();
        const storeName = idbStoreRequired(
          database,
          op.store !== undefined ? op.store : names[0] ?? "",
        );
        const store = tx.objectStore(storeName);
        if (kind === "put" || kind === "add") {
          if (!Object.prototype.hasOwnProperty.call(op, "value")) {
            throw new Error(`${kind} needs a value`);
          }
          const hasKeyPath = !(
            store.keyPath === null ||
            store.keyPath === undefined ||
            store.keyPath === ""
          );
          const key = idbRawKey(op.key);
          let request;
          if (hasKeyPath || key === undefined) {
            request = store[kind](op.value);
          } else {
            request = store[kind](op.value, key);
          }
          const result = await idbReq(request);
          lastKey = result === undefined ? "" : idbFormatValue(result);
          results.push(result === undefined ? null : result);
        } else if (kind === "get") {
          if (op.key === undefined || op.key === null) throw new Error("get needs a key");
          const value = await idbReq(store.get(idbRawKey(op.key)));
          results.push(value === undefined ? null : value);
        } else if (kind === "getall") {
          const query =
            op.key === undefined || op.key === null ? undefined : idbRawKey(op.key);
          const values = await idbReq(store.getAll(query));
          results.push(values);
        } else if (kind === "delete" || kind === "remove") {
          if (op.key === undefined || op.key === null) throw new Error("delete needs a key");
          await idbReq(store.delete(idbRawKey(op.key)));
          results.push(true);
        } else if (kind === "clear") {
          await idbReq(store.clear());
          results.push(true);
        } else if (kind === "count") {
          const query =
            op.key === undefined || op.key === null ? undefined : idbRawKey(op.key);
          results.push(await idbReq(store.count(query)));
        } else if (kind === "abort") {
          throw new Error("transaction aborted");
        } else {
          throw new Error(`unknown transaction op: ${kind || "(empty)"}`);
        }
      }
      return idbFormatJSON(results);
    });
  };

  const idbExportStore = async (storeArg) => {
    return idbFormatJSON(await idbQueryEntries(storeArg));
  };

  const idbParseImportEntries = (dataArg) => {
    const text = String(dataArg ?? "").trim();
    if (!text) return [];
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("import data is not valid JSON");
    }
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.entries)) return parsed.entries;
    throw new Error("import data must be a JSON array of records or entries");
  };

  const idbImportStore = async (storeArg, dataArg, modeArg) => {
    const database = idbRequire();
    const storeName = idbStoreRequired(database, storeArg);
    const entries = idbParseImportEntries(dataArg);
    const modeText = String(modeArg ?? "put")
      .trim()
      .toLowerCase();
    const mode = modeText.includes("add")
      ? "add"
      : modeText.includes("replace") || modeText.includes("overwrite")
        ? "replace"
        : "put";
    await idbTx(storeName, "readwrite", async (tx) => {
      const store = tx.objectStore(storeName);
      const hasKeyPath = !(
        store.keyPath === null ||
        store.keyPath === undefined ||
        store.keyPath === ""
      );
      if (mode === "replace") await idbReq(store.clear());
      for (const item of entries) {
        const isEntry =
          item &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          Object.prototype.hasOwnProperty.call(item, "value") &&
          Object.prototype.hasOwnProperty.call(item, "key");
        const value = isEntry ? item.value : item;
        const key = isEntry ? idbRawKey(item.key) : undefined;
        let request;
        const writeMode = mode === "add" ? "add" : "put";
        if (hasKeyPath || key === undefined) {
          request = store[writeMode](value);
        } else {
          request = store[writeMode](value, key);
        }
        const result = await idbReq(request);
        lastKey = result === undefined ? "" : idbFormatValue(result);
      }
    });
    return "";
  };

  const idbExportDatabase = async () => {
    const database = idbRequire();
    const stores = [];
    for (const storeName of idbStoreNames(database)) {
      const data = await idbTx(storeName, "readonly", async (tx) => {
        const store = tx.objectStore(storeName);
        const indexes = Array.from(store.indexNames || []).map((indexName) => {
          const index = store.index(indexName);
          return {
            name: indexName,
            keyPath: index.keyPath,
            unique: index.unique,
            multiEntry: index.multiEntry,
          };
        });
        return {
          name: storeName,
          keyPath: store.keyPath,
          autoIncrement: store.autoIncrement,
          indexes,
          entries: await idbCollectEntries(store),
        };
      });
      stores.push(data);
    }
    return idbFormatJSON({
      name: database.name,
      version: database.version,
      stores,
    });
  };

  const idbImportDatabase = async (dataArg, nameArg) => {
    if (!idb) throw new Error("IndexedDB is not supported in this browser");
    const text = String(dataArg ?? "").trim();
    if (!text) throw new Error("database data is empty");
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("database data is not valid JSON");
    }
    if (!parsed || typeof parsed !== "object") {
      throw new Error("database data must be a JSON object");
    }
    const name =
      String(nameArg ?? "").trim() || String(parsed.name ?? "").trim();
    if (!name) throw new Error("database name is empty");

    let storeDefs = [];
    if (Array.isArray(parsed.stores)) {
      storeDefs = parsed.stores
        .map((def) => {
          if (typeof def === "string") {
            return {
              name: def.trim(),
              keyPath: null,
              autoIncrement: false,
              indexes: [],
              entries: [],
            };
          }
          if (!def || typeof def !== "object") return null;
          return {
            name: String(def.name ?? "").trim(),
            keyPath: def.keyPath === undefined ? null : def.keyPath,
            autoIncrement: !!def.autoIncrement,
            indexes: Array.isArray(def.indexes) ? def.indexes : [],
            entries: Array.isArray(def.entries) ? def.entries : [],
          };
        })
        .filter(Boolean);
    } else if (parsed.stores && typeof parsed.stores === "object") {
      storeDefs = Object.entries(parsed.stores).map(([storeName, entries]) => ({
        name: String(storeName).trim(),
        keyPath: null,
        autoIncrement: false,
        indexes: [],
        entries: Array.isArray(entries) ? entries : [],
      }));
    }
    for (const def of storeDefs) {
      if (!def.name) throw new Error("a store in the import has no name");
    }

    if (db) idbClose();
    await idbDeleteRaw(name);
    let rawVersion = Number(parsed.version);
    const version =
      Number.isFinite(rawVersion) && rawVersion >= 1 ? Math.floor(rawVersion) : 1;

    const opened = await new Promise((resolve, reject) => {
      let failure = null;
      let request;
      try {
        request = idb.open(name, version);
      } catch (err) {
        reject(err);
        return;
      }
      request.onupgradeneeded = () => {
        try {
          const upgradeTx = request.transaction;
          for (const def of storeDefs) {
            const options = { autoIncrement: !!def.autoIncrement };
            if (def.keyPath !== null && def.keyPath !== undefined && def.keyPath !== "") {
              options.keyPath = def.keyPath;
            }
            const store = request.result.createObjectStore(def.name, options);
            for (const indexDef of def.indexes) {
              if (!indexDef || typeof indexDef !== "object") continue;
              const indexName = String(indexDef.name ?? "").trim();
              if (!indexName) continue;
              const keyPath = indexDef.keyPath;
              if (
                keyPath === undefined ||
                keyPath === null ||
                keyPath === "" ||
                (Array.isArray(keyPath) && !keyPath.length)
              ) {
                throw new Error(`index ${indexName} has no key path`);
              }
              store.createIndex(indexName, keyPath, {
                unique: !!indexDef.unique,
                multiEntry: !!indexDef.multiEntry,
              });
            }
          }
          void upgradeTx;
        } catch (err) {
          failure = err;
          try {
            request.transaction.abort();
          } catch {
            // ignore
          }
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(failure || request.error || new Error("could not create database"));
      request.onblocked = () =>
        reject(failure || new Error("database import is blocked by another connection"));
    });

    db = idbWatch(opened);

    for (const def of storeDefs) {
      if (!def.entries.length) continue;
      await idbTx(def.name, "readwrite", async (tx) => {
        const store = tx.objectStore(def.name);
        const hasKeyPath = !(
          store.keyPath === null ||
          store.keyPath === undefined ||
          store.keyPath === ""
        );
        for (const item of def.entries) {
          const isEntry =
            item &&
            typeof item === "object" &&
            !Array.isArray(item) &&
            Object.prototype.hasOwnProperty.call(item, "value") &&
            Object.prototype.hasOwnProperty.call(item, "key");
          const value = isEntry ? item.value : item;
          const key = isEntry ? idbRawKey(item.key) : undefined;
          let request;
          if (hasKeyPath || key === undefined) {
            request = store.put(value);
          } else {
            request = store.put(value, key);
          }
          const result = await idbReq(request);
          lastKey = result === undefined ? "" : idbFormatValue(result);
        }
      });
    }
    return "";
  };
}
