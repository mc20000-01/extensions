// Minimal IndexedDB fake for extension regression tests. It supports the
// operations used by IndexedDB/src/setup.js: open/upgrade, stores, indexes,
// requests, cursors, ranges, getAll/getAllKeys, count and delete.

class NameList {
  constructor(iterable = []) {
    this._set = new Set(iterable);
  }
  get length() {
    return this._set.size;
  }
  contains(name) {
    return this._set.has(name);
  }
  item(index) {
    return [...this._set][index] ?? null;
  }
  [Symbol.iterator]() {
    return this._set[Symbol.iterator]();
  }
}

function clone(value) {
  if (value === undefined) return undefined;
  return structuredClone(value);
}

function keyTypeRank(key) {
  if (Array.isArray(key)) return 3;
  if (typeof key === "number") return 1;
  if (typeof key === "string") return 2;
  return 4;
}

export function compareKeys(a, b) {
  if (a === b) return 0;
  const ra = keyTypeRank(a);
  const rb = keyTypeRank(b);
  if (ra !== rb) return ra - rb;
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const cmp = compareKeys(a[i], b[i]);
      if (cmp !== 0) return cmp;
    }
    return a.length - b.length;
  }
  return a < b ? -1 : 1;
}

function validKey(key) {
  if (Array.isArray(key)) return key.every(validKey);
  return typeof key === "number" || typeof key === "string";
}

export class FakeKeyRange {
  constructor(lower = undefined, upper = undefined, lowerOpen = false, upperOpen = false) {
    this.lower = lower;
    this.upper = upper;
    this.lowerOpen = !!lowerOpen;
    this.upperOpen = !!upperOpen;
  }
  includes(key) {
    if (this.lower !== undefined) {
      const cmp = compareKeys(key, this.lower);
      if (this.lowerOpen ? cmp <= 0 : cmp < 0) return false;
    }
    if (this.upper !== undefined) {
      const cmp = compareKeys(key, this.upper);
      if (this.upperOpen ? cmp >= 0 : cmp > 0) return false;
    }
    return true;
  }
  static bound(lower, upper, lowerOpen = false, upperOpen = false) {
    return new FakeKeyRange(lower, upper, lowerOpen, upperOpen);
  }
  static lowerBound(lower, open = false) {
    return new FakeKeyRange(lower, undefined, open, false);
  }
  static upperBound(upper, open = false) {
    return new FakeKeyRange(undefined, upper, false, open);
  }
  static only(value) {
    return new FakeKeyRange(value, value, false, false);
  }
}

function matchesQuery(key, query) {
  if (query === undefined || query === null) return true;
  if (query instanceof FakeKeyRange) return query.includes(key);
  return compareKeys(key, query) === 0;
}

function keyPathParts(keyPath) {
  if (Array.isArray(keyPath)) return keyPath.map((part) => String(part).split("."));
  if (typeof keyPath === "string" && keyPath) return [keyPath.split(".")];
  return null;
}

function valueAtPath(value, parts) {
  let current = value;
  for (const part of parts) {
    if (current === undefined || current === null) return undefined;
    current = current[part];
  }
  return current;
}

function extractStoreKey(value, keyPath, explicitKey, store) {
  if (keyPath === null || keyPath === undefined || keyPath === "") {
    if (explicitKey !== undefined) return explicitKey;
    raiseError("DataError", "key is required");
  }
  const partsList = Array.isArray(keyPath) ? keyPathParts(keyPath) : keyPathParts(keyPath);
  if (Array.isArray(keyPath)) {
    const key = keyPath.map((_, index) => valueAtPath(value, partsList[index]));
    if (key.some((part) => part === undefined)) return undefined;
    return key;
  }
  const found = valueAtPath(value, partsList[0]);
  if (found !== undefined) return found;
  if (explicitKey !== undefined) return explicitKey;
  if (store.autoIncrement) {
    store.autoInc += 1;
    return store.autoInc;
  }
  return undefined;
}

function raiseError(name, message) {
  const error = new Error(message);
  error.name = name;
  throw error;
}

class FakeRequest {
  constructor(tx, run) {
    this.result = undefined;
    this.error = null;
    this.readyState = "pending";
    this.onsuccess = null;
    this.onerror = null;
    this.onupgradeneeded = null;
    this.onblocked = null;
    this.transaction = tx;
    this._tx = tx;
    this._run = run;
  }
}

class FakeTransaction {
  constructor(record, mode, storeNames) {
    this._record = record;
    this.mode = mode;
    this._storeNames = new Set(storeNames || []);
    this._pending = 0;
    this._aborted = false;
    this._finished = false;
    this.error = null;
    this.oncomplete = null;
    this.onabort = null;
    this.onerror = null;
    this._stores = new Map();
    for (const name of this._storeNames) {
      if (record.stores.has(name)) this._stores.set(name, new FakeStore(this, record.stores.get(name)));
    }
  }
  objectStore(name) {
    const store = this._stores.get(String(name));
    if (!store) raiseError("NotFoundError", `object store not found: ${name}`);
    return store;
  }
  _enqueue(run, template) {
    // Cursor continue() reuses the original request object, as IndexedDB does.
    const request = template || new FakeRequest(this, run);
    this._pending += 1;
    queueMicrotask(() => {
      if (this._aborted) {
        request.error = this.error || raiseError("AbortError", "transaction aborted");
        try {
          if (request.onerror) request.onerror({ target: request });
        } catch {
          // ignore
        }
        this._pending -= 1;
        this._maybeComplete();
        return;
      }
      try {
        request.result = run(request);
        request.readyState = "done";
        if (request.onsuccess) request.onsuccess({ target: request });
      } catch (err) {
        request.error = err;
        request.readyState = "done";
        this.error = err;
        try {
          if (request.onerror) request.onerror({ target: request });
          else if (this.onerror) this.onerror({ target: request });
        } catch {
          // ignore
        }
      }
      this._pending -= 1;
      this._maybeComplete();
    });
    return request;
  }
  _maybeComplete() {
    if (this._pending !== 0 || this._aborted || this._finished) return;
    // Wait one more microtask so request success callbacks can issue cursor
    // continue calls or follow-up requests in the same transaction.
    queueMicrotask(() => {
      if (this._pending !== 0 || this._aborted || this._finished) return;
      this._finished = true;
      try {
        if (this.oncomplete) this.oncomplete({ target: this });
      } catch {
        // ignore
      }
    });
  }
  abort() {
    if (this._aborted || this._finished) return;
    this._aborted = true;
    this.error = raiseError("AbortError", "transaction aborted");
    if (this.onabort) this.onabort({ target: this });
  }
}

class FakeCursor {
  constructor(entries, index, tx, source, direction, request) {
    this._entries = entries;
    this._index = index;
    this._tx = tx;
    this._source = source;
    this._direction = direction;
    this._request = request;
    this._requested = false;
    this._update();
  }
  _update() {
    const entry = this._entries[this._index];
    this.primaryKey = entry ? entry.primaryKey : undefined;
    this.key = entry ? entry.key : undefined;
    this.value = entry ? clone(entry.value) : undefined;
  }
  continue() {
    if (this._requested) raiseError("InvalidStateError", "cursor already continued");
    this._requested = true;
    this._source._openCursor(
      this._tx,
      this._direction,
      this._entries,
      this._index + 1,
      this._request,
    );
  }
}

class FakeIndex {
  constructor(store, meta) {
    this._store = store;
    this._stats = store._stats;
    this.name = meta.name;
    this.keyPath = meta.keyPath;
    this.unique = !!meta.unique;
    this.multiEntry = !!meta.multiEntry;
    this._meta = meta;
    this._upgrade = false;
  }
  _entries(query) {
    const out = [];
    for (const [primaryKey, value] of this._store._record.values) {
      const keys = this._keysFor(value);
      for (const key of keys) {
        if (!matchesQuery(key, query)) continue;
        out.push({ primaryKey, key, value });
      }
    }
    out.sort((a, b) => compareKeys(a.key, b.key) || compareKeys(a.primaryKey, b.primaryKey));
    return out;
  }
  _keysFor(value) {
    const raw = Array.isArray(this.keyPath)
      ? this.keyPath.map((part) => valueAtPath(value, [part.split(".")]))
      : valueAtPath(value, [String(this.keyPath).split(".")]);
    if (this.multiEntry && Array.isArray(raw)) {
      const seen = new Set();
      const keys = [];
      for (const item of raw) {
        if (!validKey(item)) continue;
        const token = JSON.stringify(item);
        if (seen.has(token)) continue;
        seen.add(token);
        keys.push(item);
      }
      return keys;
    }
    if (!validKey(raw)) return [];
    return [raw];
  }
  getAll(query) {
    return this._store._tx._enqueue(() => this._entries(query).map((entry) => clone(entry.value)));
  }
  getAllKeys(query) {
    return this._store._tx._enqueue(() => this._entries(query).map((entry) => entry.primaryKey));
  }
  get(query) {
    return this._store._tx._enqueue(() => {
      const entry = this._entries(query)[0];
      return entry ? clone(entry.value) : undefined;
    });
  }
  getKey(query) {
    return this._store._tx._enqueue(() => {
      const entry = this._entries(query)[0];
      return entry ? entry.primaryKey : undefined;
    });
  }
  count(query) {
    return this._store._tx._enqueue(() => this._entries(query).length);
  }
  openCursor(query, direction = "next") {
    return this._store._cursorRequest(this._tx, this, query, direction);
  }
}

class FakeStore {
  constructor(tx, record) {
    this._tx = tx;
    this._record = record;
    this._stats = record._stats;
    this.name = record.name;
    this.keyPath = record.keyPath;
    this.autoIncrement = record.autoIncrement;
    this._indexes = new Map();
    for (const [name, meta] of record.indexes) this._indexes.set(name, meta);
  }
  get indexNames() {
    return new NameList(this._indexes.keys());
  }
  createIndex(name, keyPath, options = {}) {
    this._record.indexes.set(String(name), {
      name: String(name),
      keyPath,
      unique: !!options.unique,
      multiEntry: !!options.multiEntry,
    });
    this._indexes = new Map(this._record.indexes);
  }
  deleteIndex(name) {
    this._record.indexes.delete(String(name));
    this._indexes.delete(String(name));
  }
  index(name) {
    const meta = this._record.indexes.get(String(name));
    if (!meta) raiseError("NotFoundError", `index not found: ${name}`);
    return new FakeIndex(this, meta);
  }
  _write(mode, valueArg, keyArg) {
    const tx = this._tx;
    return tx._enqueue(() => {
      const value = clone(valueArg);
      let key = extractStoreKey(value, this.keyPath, keyArg, this._record);
      if (!validKey(key)) raiseError("DataError", "invalid key");
      if (Array.isArray(this.keyPath) && key === undefined) raiseError("DataError", "key is required");
      if (mode === "add" && this._record.values.has(key)) {
        raiseError("ConstraintError", "key already exists");
      }
      if (this._record.autoIncrement && this.keyPath !== null && typeof this.keyPath === "string") {
        if (valueAtPath(value, [this.keyPath.split(".")]) === undefined) {
          valueAtPath; // placeholder; assign below
          const parts = this.keyPath.split(".");
          let target = value;
          for (let i = 0; i < parts.length - 1; i++) {
            if (!target[parts[i]] || typeof target[parts[i]] !== "object") target[parts[i]] = {};
            target = target[parts[i]];
          }
          target[parts[parts.length - 1]] = key;
        }
      }
      this._record.values.set(key, value);
      if (typeof key === "number" && key > this._record.autoInc) this._record.autoInc = key;
      return key;
    });
  }
  put(value, key) {
    return this._write("put", value, key);
  }
  add(value, key) {
    return this._write("add", value, key);
  }
  get(key) {
    return this._tx._enqueue(() => clone(this._record.values.get(key)));
  }
  getAll(query) {
    return this._tx._enqueue(() => {
      return [...this._record.values.entries()]
        .filter(([key]) => matchesQuery(key, query))
        .sort(([a], [b]) => compareKeys(a, b))
        .map(([, value]) => clone(value));
    });
  }
  getAllKeys(query) {
    return this._tx._enqueue(() => {
      return [...this._record.values.keys()]
        .filter((key) => matchesQuery(key, query))
        .sort(compareKeys);
    });
  }
  delete(key) {
    return this._tx._enqueue(() => {
      this._record.values.delete(key);
      return undefined;
    });
  }
  clear() {
    return this._tx._enqueue(() => {
      this._record.values.clear();
      return undefined;
    });
  }
  count(query) {
    return this._tx._enqueue(() => {
      if (query === undefined || query === null) return this._record.values.size;
      return [...this._record.values.keys()].filter((key) => matchesQuery(key, query)).length;
    });
  }
  _entries() {
    return [...this._record.values.entries()]
      .sort(([a], [b]) => compareKeys(a, b))
      .map(([primaryKey, value]) => ({ primaryKey, key: primaryKey, value }));
  }
  _cursorRequest(tx, source, query, direction) {
    const dir = /prev/i.test(String(direction)) ? "prev" : "next";
    let entries;
    if (source instanceof FakeIndex) entries = source._entries(query);
    else entries = this._entries().filter((entry) => matchesQuery(entry.primaryKey, query));
    if (dir === "prev") entries = entries.slice().reverse();
    return source._openCursor(tx, dir, entries, 0);
  }
  _openCursor(tx, direction, entries, index) {
    if (index === undefined) {
      // Fresh store cursor request: collect entries now.
      const storeSource = this;
      return tx._enqueue(() => {
        const dir = /prev/i.test(String(direction)) ? "prev" : "next";
        let cursorEntries = storeSource._entries();
        if (dir === "prev") cursorEntries = cursorEntries.slice().reverse();
        const handler = {
          _openCursor: (tx2, dir2, entries2, idx2) => {
            const request = tx2._enqueue(() => {
              if (idx2 >= entries2.length) return null;
              return new FakeCursor(entries2, idx2, tx2, handler, dir2);
            });
            return request;
          },
        };
        if (!cursorEntries.length) return null;
        return new FakeCursor(cursorEntries, 0, tx, handler, dir);
      });
    }
    // Continuation from FakeIndex or FakeCursor.
    const request = tx._enqueue(() => {
      if (index >= entries.length) return null;
      return new FakeCursor(entries, index, tx, this, direction);
    });
    return request;
  }
  openCursor(query, direction = "next") {
    if (this._stats) this._stats.storeCursors += 1;
    const dir = /prev/i.test(String(direction)) ? "prev" : "next";
    let entries = this._entries().filter((entry) => matchesQuery(entry.primaryKey, query));
    if (dir === "prev") entries = entries.slice().reverse();
    const source = {
      _openCursor: (tx, _dir, list, idx, template) => {
        return tx._enqueue(
          (request) =>
            idx >= list.length
              ? null
              : new FakeCursor(list, idx, tx, source, dir, request),
          template,
        );
      },
    };
    return source._openCursor(this._tx, dir, entries, 0);
  }
}

// FakeIndex.openCursor needs the same source protocol as FakeStore.
FakeIndex.prototype.openCursor = function openCursor(query, direction = "next") {
  if (this._stats) this._stats.indexCursors += 1;
  const dir = /prev/i.test(String(direction)) ? "prev" : "next";
  let entries = this._entries(query);
  if (dir === "prev") entries = entries.slice().reverse();
  const source = {
    _openCursor: (tx, _dir, list, idx, template) =>
      tx._enqueue(
        (request) =>
          idx >= list.length
            ? null
            : new FakeCursor(list, idx, tx, source, dir, request),
        template,
      ),
  };
  return source._openCursor(this._store._tx, dir, entries, 0);
};

class FakeDatabase {
  constructor(record) {
    this._record = record;
    this.name = record.name;
    this.version = record.version;
    this._closed = false;
  }
  get objectStoreNames() {
    return new NameList(this._record.stores.keys());
  }
  createObjectStore(name, options = {}) {
    const key = String(name);
    if (this._record.stores.has(key)) raiseError("ConstraintError", `store already exists: ${key}`);
    const record = {
      name: key,
      keyPath: options.keyPath ?? null,
      autoIncrement: !!options.autoIncrement,
      values: new Map(),
      indexes: new Map(),
      autoInc: 0,
      _stats: this._record._stats,
    };
    this._record.stores.set(key, record);
    return new FakeStore(null, record);
  }
  deleteObjectStore(name) {
    this._record.stores.delete(String(name));
  }
  transaction(names, mode = "readonly") {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
      if (!this._record.stores.has(String(name))) {
        raiseError("NotFoundError", `object store not found: ${name}`);
      }
    }
    return new FakeTransaction(this._record, mode, list);
  }
  close() {
    this._closed = true;
  }
}

export function createFakeIndexedDB() {
  const databases = new Map();
  const stats = { storeCursors: 0, indexCursors: 0 };
  return {
    stats,
    cmp: compareKeys,
    open(name, version) {
      const key = String(name);
      const request = new FakeRequest(null, null);
      queueMicrotask(() => {
        let record = databases.get(key);
        const isNew = !record;
        const oldVersion = record ? record.version : 0;
        if (!record) {
          record = { name: key, version: 0, stores: new Map(), _stats: stats };
          databases.set(key, record);
        }
        const targetVersion =
          version === undefined ? (isNew ? 1 : record.version) : Math.trunc(Number(version));
        request.result = new FakeDatabase(record);
        if (isNew || targetVersion > record.version) {
          record.version = targetVersion;
          request.result.version = targetVersion;
          const upgradeTx = new FakeTransaction(record, "versionchange", [...record.stores.keys()]);
          request.transaction = upgradeTx;
          try {
            if (request.onupgradeneeded) {
              request.onupgradeneeded({
                oldVersion,
                newVersion: targetVersion,
                target: request,
              });
            }
          } catch (err) {
            request.error = err;
            if (request.onerror) request.onerror({ target: request });
            return;
          }
          if (upgradeTx._aborted) {
            request.error = upgradeTx.error;
            if (request.onerror) request.onerror({ target: request });
            return;
          }
        }
        if (request.onsuccess) request.onsuccess({ target: request });
      });
      return request;
    },
    deleteDatabase(name) {
      const key = String(name);
      const request = new FakeRequest(null, null);
      queueMicrotask(() => {
        databases.delete(key);
        request.result = undefined;
        if (request.onsuccess) request.onsuccess({ target: request });
      });
      return request;
    },
    async databases() {
      return [...databases.values()].map((record) => ({ name: record.name, version: record.version }));
    },
    _databases: databases,
  };
}
