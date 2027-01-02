import { loadExtension } from "../tools/test-harness.mjs";
import { createFakeIndexedDB, FakeKeyRange } from "./fake-indexeddb.mjs";
import { test } from "./helpers.mjs";

const parse = (text) => JSON.parse(text);

await test("IndexedDB", async (t) => {
  const fake = createFakeIndexedDB();
  const env = await loadExtension("IndexedDB", {
    globals: { indexedDB: fake, IDBKeyRange: FakeKeyRange },
  });
  const ext = env.instance;

  t.eq(ext.indexedDBSupported(), true, "IndexedDB reported supported");
  t.eq(await ext.openDatabase({ NAME: "testdb", VERSION: 1 }), "", "open database");
  t.eq(await ext.databaseName(), "testdb", "database name");
  t.eq(await ext.databaseVersion(), 1, "database version");
  t.eq(ext.databaseOpen(), true, "database open flag");
  const info = parse(await ext.databaseInfo());
  t.eq(info.open, true, "info open");
  t.deepEq(info.stores, [], "info empty stores");
  t.deepEq(parse(await ext.listDatabases()).map((db) => db.name), ["testdb"], "list databases");

  t.eq(await ext.createStore({ STORE: "records", KEYPATH: "id", AUTOINC: "false" }), "", "create store");
  t.eq(await ext.storeExists({ STORE: "records" }), true, "store exists");
  t.deepEq(parse(await ext.listStores()), ["records"], "list stores");
  t.deepEq(parse(await ext.storeInfo({ STORE: "records" })), {
    name: "records",
    keyPath: "id",
    autoIncrement: false,
    indexes: [],
  }, "store info");

  t.eq(await ext.createIndex({
    INDEX: "byName",
    STORE: "records",
    KEYPATH: "name",
    UNIQUE: "false",
    MULTIENTRY: "false",
  }), "", "create name index");
  t.eq(await ext.createIndex({
    INDEX: "byTag",
    STORE: "records",
    KEYPATH: "tags",
    UNIQUE: "false",
    MULTIENTRY: "true",
  }), "", "create multi-entry tag index");
  t.eq(await ext.indexExists({ INDEX: "byName", STORE: "records" }), true, "index exists");
  t.deepEq(parse(await ext.listIndexes({ STORE: "records" })), ["byName", "byTag"], "list indexes");
  const indexInfo = parse(await ext.indexInfo({ INDEX: "byTag", STORE: "records" }));
  t.eq(indexInfo.multiEntry, true, "multiEntry index info");
  t.eq(indexInfo.keyPath, "tags", "index keyPath info");

  const records = [
    { id: 3, name: "Charlie", age: 30, nested: { city: "Paris" }, tags: ["x", "y"] },
    { id: 1, name: "Alice", age: 20, nested: { city: "London" }, tags: ["a"] },
    { id: 2, name: "Bob", age: 25, nested: { city: "Paris" }, tags: ["a", "b"] },
    { id: 4, name: "Dan", nested: { city: "Berlin" }, tags: [] },
  ];
  for (const record of records) {
    t.eq(await ext.putRecord({
      VALUE: JSON.stringify(record),
      KEY: "",
      STORE: "records",
    }), "", `put record ${record.id}`);
  }
  t.eq(await ext.countRecords({ STORE: "records" }), 4, "four records stored");
  t.eq(await ext.recordExists({ KEY: "2", STORE: "records" }), true, "record 2 exists");
  t.eq(await ext.recordExists({ KEY: "99", STORE: "records" }), false, "record 99 missing");
  t.deepEq(parse(await ext.getAllKeys({ STORE: "records" })), [1, 2, 3, 4], "keys sorted by primary key");
  t.deepEq(parse(await ext.getAllRecords({ STORE: "records" })).map((r) => r.name), ["Alice", "Bob", "Charlie", "Dan"], "values sorted by primary key");
  t.eq(parse(await ext.getRecord({ KEY: "2", STORE: "records" })).name, "Bob", "get record");
  t.eq(await ext.getRecord({ KEY: "42", STORE: "records" }), "", "missing record");
  t.eq(await ext.addRecord({ VALUE: JSON.stringify({ id: 1, name: "Dup" }), KEY: "", STORE: "records" }), "", "duplicate add returns empty");
  t.ok(ext.indexedDBLastError().includes("key already exists"), "duplicate add error recorded");
  ext.clearIndexedDBError();

  // Full-store text search is cursor-driven and ordered by primary key.
  const paris = await parse(await ext.searchStore({ STORE: "records", TEXT: "PARIS" }));
  t.deepEq(paris.map((r) => r.id), [2, 3], "text search order and case-insensitive match");
  t.deepEq(await parse(await ext.searchStore({ STORE: "records", TEXT: "" })).map((r) => r.id), [1, 2, 3, 4], "empty search returns all");
  t.deepEq(await parse(await ext.searchStoreLimit({ STORE: "records", TEXT: "", LIMIT: "2" })).map((r) => r.id), [1, 2], "limited store search");
  t.deepEq(await parse(await ext.searchStoreLimit({ STORE: "records", TEXT: "", LIMIT: "0" })).map((r) => r.id), [1, 2, 3, 4], "zero limit returns all");
  t.deepEq((await parse(await ext.searchEntriesLimit({ STORE: "records", TEXT: "", LIMIT: "2" }))).map((r) => r.key), [1, 2], "limited entry search");
  const parisEntries = await parse(await ext.searchEntries({ STORE: "records", TEXT: "paris" }));
  t.deepEq(parisEntries.map((entry) => entry.key), [2, 3], "search entries include primary keys");
  t.eq(parisEntries[0].value.name, "Bob", "search entry value");

  // Field searches across match modes and paths.
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "contains",
    VALUE: "LI",
  })).map((r) => r.name), ["Alice", "Charlie"], "contains match case-insensitive");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "starts-with",
    VALUE: "b",
  })).map((r) => r.name), ["Bob"], "starts-with match");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "ends-with",
    VALUE: "n",
  })).map((r) => r.name), ["Dan"], "ends-with match");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "age",
    MATCH: "greater-than",
    VALUE: "21",
  })).map((r) => r.id), [2, 3], "numeric greater-than fallback cursor");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "age",
    MATCH: "less-than",
    VALUE: "26",
  })).map((r) => r.id), [1, 2], "numeric less-than fallback cursor");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "nested.city",
    MATCH: "equals",
    VALUE: "Paris",
  })).map((r) => r.id), [2, 3], "nested field match");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "nested['city']",
    MATCH: "equals",
    VALUE: "Paris",
  })).map((r) => r.id), [2, 3], "bracket field path");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "age",
    MATCH: "exists",
    VALUE: "",
  })).map((r) => r.id), [1, 2, 3], "exists excludes missing field");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "regex",
    VALUE: "^a",
  })).map((r) => r.id), [1], "regex match");
  t.deepEq(parse(await ext.searchField({
    STORE: "records",
    FIELD: "tags",
    MATCH: "contains",
    VALUE: "a",
  })).map((r) => r.id), [1, 2], "multi-entry field uses fallback");
  const fieldEntries = await parse(await ext.searchFieldEntries({
    STORE: "records",
    FIELD: "age",
    MATCH: "greater-than",
    VALUE: "21",
  }));
  t.deepEq(fieldEntries.map((entry) => entry.key), [2, 3], "field entries sorted by primary key");

  // Indexed keyPath and index fast paths.
  const beforeStoreCursors = fake.stats.storeCursors;
  const beforeIndexCursors = fake.stats.indexCursors;
  const equalName = await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "equals",
    VALUE: "Alice",
  }));
  t.deepEq(equalName.map((r) => r.id), [1], "indexed equals match");
  t.ok(fake.stats.indexCursors > beforeIndexCursors, "name index cursor used");
  t.eq(fake.stats.storeCursors, beforeStoreCursors, "store cursor not scanned for indexed field");

  const beforeStore2 = fake.stats.storeCursors;
  const idGreater = await parse(await ext.searchField({
    STORE: "records",
    FIELD: "id",
    MATCH: "greater-than",
    VALUE: "1",
  }));
  t.deepEq(idGreater.map((r) => r.id), [2, 3, 4], "store keyPath range fast path");
  t.ok(fake.stats.storeCursors > beforeStore2, "store cursor used for keyPath range");

  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "equals",
    VALUE: "bob",
  })), [], "equals is case-sensitive");

  // Index query blocks.
  t.eq(await parse(await ext.getRecordByIndex({
    STORE: "records",
    INDEX: "byName",
    VALUE: "Alice",
  })).id, 1, "get by index");
  t.deepEq(await parse(await ext.getAllRecordsByIndex({
    STORE: "records",
    INDEX: "byName",
    VALUE: "Alice",
  })).map((r) => r.id), [1], "get all by index");
  t.eq(await ext.getKeyByIndex({
    STORE: "records",
    INDEX: "byName",
    VALUE: "Bob",
  }), "2", "get key by index");
  t.deepEq(await parse(await ext.getAllRecordsByIndex({
    STORE: "records",
    INDEX: "byTag",
    VALUE: "a",
  })).map((r) => r.id), [1, 2], "multi-entry index lookup");
  t.deepEq(await parse(await ext.getRecordsByIndexRange({
    STORE: "records",
    INDEX: "byName",
    LOW: "A",
    HIGH: "C",
    BOUNDS: "closed",
  })).map((r) => r.name), ["Alice", "Bob"], "index range lookup");

  // Update and delete keep searches and indexes consistent.
  t.eq(await ext.putRecord({
    VALUE: JSON.stringify({ id: 2, name: "Bobby", age: 26, nested: { city: "Paris" }, tags: ["a"] }),
    KEY: "",
    STORE: "records",
  }), "", "update record");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "equals",
    VALUE: "Bob",
  })), [], "old indexed value removed");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "equals",
    VALUE: "Bobby",
  })).map((r) => r.id), [2], "new indexed value found");
  await ext.deleteRecord({ KEY: "4", STORE: "records" });
  t.eq(await ext.countRecords({ STORE: "records" }), 3, "delete record updates count");
  t.deepEq(await parse(await ext.searchFieldLimit({
    STORE: "records",
    FIELD: "name",
    MATCH: "exists",
    VALUE: "",
    LIMIT: "2",
  })).map((r) => r.id), [1, 2], "limited field search");
  t.deepEq(await parse(await ext.searchFieldLimit({
    STORE: "records",
    FIELD: "id",
    MATCH: "greater-than",
    VALUE: "0",
    LIMIT: "2",
  })).map((r) => r.id), [1, 2], "limited indexed range keeps primary-key order");
  t.deepEq(await parse(await ext.searchFieldEntriesLimit({
    STORE: "records",
    FIELD: "name",
    MATCH: "equals",
    VALUE: "Bobby",
    LIMIT: "1",
  })).map((r) => r.key), [2], "limited field entries");
  t.deepEq(await parse(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "contains",
    VALUE: "dan",
  })), [], "deleted record not found");

  // Cursor range and reverse order.
  await ext.openCursor({ STORE: "records", DIRECTION: "next", LOW: "1", HIGH: "3", BOUNDS: "open" });
  t.eq(ext.cursorDone(), false, "cursor positioned");
  t.eq(ext.cursorKey(), "2", "open bounds exclude endpoints");
  t.eq(parse(ext.cursorValue()).name, "Bobby", "cursor value");
  await ext.cursorNext();
  t.eq(ext.cursorDone(), true, "cursor finished");
  await ext.openCursor({ STORE: "records", DIRECTION: "prev", LOW: "", HIGH: "", BOUNDS: "closed" });
  t.eq(ext.cursorKey(), "3", "reverse cursor starts at highest key");
  await ext.cursorNext();
  t.eq(ext.cursorKey(), "2", "reverse cursor moves down");
  await ext.cursorClose();

  // Guarded errors: missing store, bad regex, closed database.
  t.eq(await ext.searchStore({ STORE: "missing", TEXT: "" }), "[]", "missing store returns empty array");
  t.ok(ext.indexedDBLastError().includes("store not found"), "missing store error recorded");
  ext.clearIndexedDBError();
  t.eq(ext.indexedDBLastError(), "", "clear error");
  t.eq(await ext.searchField({
    STORE: "records",
    FIELD: "name",
    MATCH: "regex",
    VALUE: "[",
  }), "[]", "invalid regex returns empty array");
  t.ok(ext.indexedDBLastError().length > 0, "regex error recorded");
  ext.clearIndexedDBError();
  ext.closeDatabase();
  t.eq(ext.databaseOpen(), false, "database closed");
  t.eq(await ext.searchStore({ STORE: "records", TEXT: "Alice" }), "[]", "closed database returns empty array");
  t.ok(ext.indexedDBLastError().includes("no database is open"), "closed database error recorded");
  env.close();
});
