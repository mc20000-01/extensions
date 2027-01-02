# IndexedDB

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/indexeddb)](https://marketplace.sdisk.us/@sandisk/indexeddb)

Use real browser IndexedDB storage from Scratch projects: databases, object
stores, indexes, records, queries, search, cursors, transactions and
import/export.

Blocks must run in an unsandboxed editor. Values and keys use JSON text:
`{"name":"Ada"}` becomes an object and `42` becomes a number. Plain text such
as `Ada` is stored as a string. Put a string key in quotes when it looks like a
number, for example `"42"`. Keys can be strings, numbers or JSON arrays.

## Database

- `open indexeddb database [NAME] version [VERSION]` opens a database. Use
  version `0` to open the current version, or a positive version to create or
  upgrade it.
- `delete indexeddb database [NAME]` deletes a whole database.
- `close indexeddb database` closes the active connection.
- `indexeddb database info`, `indexeddb database name`,
  `indexeddb database version` and `indexeddb database open?` report the
  active connection.
- `list indexeddb databases` returns `[{"name":...,"version":...}]`.
- `indexeddb supported?` reports whether the browser has IndexedDB.
- `indexeddb last error`, `clear indexeddb error` and
  `indexeddb last written key` inspect errors and the last write key.

## Object stores and indexes

- `create store [STORE] key path [KEYPATH] auto increment [AUTOINC]` creates a
  store. Leave the key path empty for out-of-line keys. Separate compound key
  paths with commas or use a JSON array such as `["first","last"]`.
- `delete store [STORE]`, `clear store [STORE]`, `list stores`,
  `store [STORE] exists?` and `info of store [STORE]` manage stores.
- `create index [INDEX] in store [STORE] key path [KEYPATH] unique [UNIQUE] multi entry [MULTIENTRY]`
  adds an index. `delete index [INDEX] from store [STORE]`,
  `list indexes in store [STORE]`, `index [INDEX] exists in store [STORE]?`
  and `info of index [INDEX] in store [STORE]` manage indexes.

## Records

- `put value [VALUE] key [KEY] in store [STORE]` writes or replaces a record.
- `add value [VALUE] key [KEY] in store [STORE]` writes only when the key is
  new.
- `get value with key [KEY] from store [STORE]` returns one value.
- `get all values from store [STORE]`, `get all keys from store [STORE]` and
  `get all entries from store [STORE]` return JSON arrays. Entries are
  `{"key":...,"value":...}`.
- `delete value with key [KEY] from store [STORE]`,
  `value with key [KEY] exists in store [STORE]?`,
  `count values in store [STORE]` and
  `count values in store [STORE] from key [LOW] to key [HIGH] bounds [BOUNDS]`.

## Queries and search

- `get first value in store [STORE] by index [INDEX] value [VALUE]`
- `get all values in store [STORE] by index [INDEX] value [VALUE]`
- `get key in store [STORE] by index [INDEX] value [VALUE]`
- `get values in store [STORE] from key [LOW] to key [HIGH] bounds [BOUNDS]`
- `get values in store [STORE] by index [INDEX] from key [LOW] to key [HIGH] bounds [BOUNDS]`
- `search store [STORE] for [TEXT]` returns matching values as a JSON array.
  Matching checks every value and key, ignoring case.
- `search entries in store [STORE] for [TEXT]` returns matching entries.
- `search store [STORE] field [FIELD] [MATCH] value [VALUE]` searches one
  field. Use dots for nested fields, for example `user.name`. Match types are
  `contains`, `equals`, `starts-with`, `ends-with`, `greater-than`,
  `less-than`, `exists` and `regex`.
- `search entries in store [STORE] field [FIELD] [MATCH] value [VALUE]`
  returns matching entries.

Bounds are `closed`, `open`, `lowerOpen` or `upperOpen`. Leave a bound key
empty for an open end.

Field searches use a matching single-entry IndexedDB index (or key path) for
`equals` and finite numeric `greater-than`, and a store cursor otherwise.
Results keep primary-key order; output values and error behavior are unchanged.

Optional limited reporters return at most `LIMIT` matches with the same JSON
output and primary-key order. `0` or an invalid limit returns all matches:
`search store [STORE] for [TEXT] limit [LIMIT]`,
`search entries in store [STORE] for [TEXT] limit [LIMIT]`,
`search store [STORE] field [FIELD] [MATCH] value [VALUE] limit [LIMIT]`, and
`search entries in store [STORE] field [FIELD] [MATCH] value [VALUE] limit [LIMIT]`.
Store cursor scans stop early after `LIMIT` matches.

## Cursor

- `open cursor in store [STORE] direction [DIRECTION] from key [LOW] to key [HIGH] bounds [BOUNDS]`
  opens a cursor and positions it on the first record. Direction is `next` or
  `prev`.
- `cursor next` moves to the next record. `delete cursor record` deletes the
  current record. `close cursor` releases it.
- `cursor done?`, `cursor key`, `cursor value` and `cursor entry` read the
  current position.

The cursor keeps its position between blocks, so it works inside Scratch loops.

## Transactions

- `run transaction [MODE] on stores [STORES] ops [OPS]` runs several
  operations in one transaction and returns the results as a JSON array.
- `MODE` is `readonly` or `readwrite`.
- `STORES` is a comma-separated list. Leave it empty to use every store.
- `OPS` is a JSON array. Each item has `op` and `store`, plus fields as
  needed:
  - `{"op":"put","store":"records","value":{"name":"Ada"},"key":1}`
  - `{"op":"add","store":"records","value":...}`
  - `{"op":"get","store":"records","key":1}`
  - `{"op":"getAll","store":"records","key":1}`
  - `{"op":"delete","store":"records","key":1}`
  - `{"op":"clear","store":"records"}`
  - `{"op":"count","store":"records"}`
  - `{"op":"abort"}` aborts the transaction.

## Import and export

- `export store [STORE]` returns a JSON array of `{"key":...,"value":...}`.
- `import into store [STORE] data [DATA] mode [MODE]` imports records. Mode is
  `put`, `add` or `replace`. `replace` clears the store first.
- `export indexeddb database` returns `{name, version, stores}` with store
  schemas, indexes and entries.
- `import indexeddb database [DATA] as [NAME]` recreates a database from that
  JSON. It replaces an existing database with the same name.

## Notes

All operations are asynchronous and reset the last error. A failed block
returns an empty string, an empty JSON array (`[]`), `0` or `false`, and stores
the error in `indexeddb last error`. Open a database before using store,
index, record, search, cursor, transaction and transfer blocks. Schema blocks
(`create store`, `delete store`, `create index`, `delete index`) reopen the
database at the next version automatically.

## Build

    extend validate
    extend build
    extend dev
