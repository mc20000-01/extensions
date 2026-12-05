# Drives

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/drives?theme=light&size=compact" width="360" height="80" title="Drives" loading="lazy" style="border:0;max-width:100%"></iframe>

An encrypted virtual filesystem for TurboWarp, PenguinMod and MistWarp.

## Paths

Paths start with a type prefix:

- `!` drive
- `@` mount
- `~` folder
- `$` link
- `&` vfs

Examples: `!/main/notes.txt`, `@/main`, `~/main/readme.txt`, `~/docs`, `$/shortcut`, `&/remote/file.txt`.

If no prefix is given, `!` is used.

## Making things

The `make` block has the same three inputs for every type: `TYPE`, `PATH`, and `NAME`.

- `make drive path [] name main` creates `!/main`.
- `make folder path ~/docs name []` creates `~/docs`.
- `make file path ~/docs/a.txt name []` creates an empty text file.
- `make link path ~/docs/a.txt name a` creates `$/a` pointing at `~/docs/a.txt`.
- `make mount path !/main name main` creates `@/main` mounted from `!/main`.
- `make vfs path https://example.com/ name remote` creates `&/remote` with that URL source.

Unused inputs stay blank. Missing parent folders are created automatically.

## Mounts

`make mount` takes the source in `PATH` and the mount name in `NAME`. The source
must be a drive (`!/name`) or vfs (`&/name`). The mount node lives at
`@/name`, and mounted content is referenced through `~/name/...`.

- `@/main` is the mount entry.
- `~/main` is the mounted drive root.
- `~/main/folder/file.txt` is a file inside the mounted drive.

Creating, reading, editing and locking through `~/name/...` operates on the
source drive. Exact `@/name` reads mount metadata, such as its `target`.

## Reading and metadata

`read [FIELD] of [PATH]` supports:

- `content` / `data`: file text, or a JSON child listing for containers.
- `children`: JSON child listing.
- `created`, `edited`: ISO timestamps.
- `count`: number of edits.
- `size`: text length.
- `type`, `name`, `path`, `target`.
- `locked`: `full`, `see`, `edit`, or `none`.
- `owner`: short owner id derived from the lock password.

## Locks

`lock [PATH] as [MODE] with [PASSWORD]` derives a per-lock key with
PBKDF2-HMAC-SHA256 (600,000 iterations), a random 16-byte salt, and AES-256-GCM.
File text is encrypted at rest. No encryption is unbreakable; security depends on
the password strength.

- `full`: hidden unless authenticated.
- `see`: read allowed after authentication, edit denied.
- `edit`: edit allowed after authentication, read denied.
- `none`: removes the lock and decrypts the subtree.

Locks apply to the whole subtree. A child lock overrides its parent lock.

`authenticate [PASSWORD]` returns an auth id when the password opens at least one
lock. Active auth ids are tried automatically by later blocks. `deauth [AUTHID]`
removes one auth id.

## Storage

`export drives` returns JSON containing the filesystem, encrypted file payloads
and lock parameters. `import drives [DATA]` replaces the current filesystem with
an exported JSON document and clears active authentication sessions. Imported
locked files stay encrypted until authenticated again.

The storage-mode block is still a placeholder and the VFS is currently in
memory only. Drives and vfs nodes can be mounted; remote vfs fetching is not
implemented yet.

## Build

    extend validate
    extend build
    extend dev
