# extensions

TurboWarp, PenguinMod and MistWarp extensions.

**Site:** https://exts.sdisk.us

| Extension                           | What it does                                                                                    | Started    | Last updated |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | ---------- | ------------ |
| [Advanced Timers](AdvancedTimers) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/advancedtimers)](https://marketplace.sdisk.us/@sandisk/advancedtimers)   | Named timers on `performance.now()`, reported in s, ms, µs or ns.                               | 2026-10-21 | 2026-11-29   |
| [More Maths](MoreMaths) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/moremaths)](https://marketplace.sdisk.us/@sandisk/moremaths)             | 583 blocks of advanced maths: trigonometry, statistics, units, distributions, physics and more. | 2026-10-21 | 2026-11-29   |
| [Optimised Blocks](OptomisedBlocks) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/optomisedblocks)](https://marketplace.sdisk.us/@sandisk/optomisedblocks) | `all at once`, `at end of frame` and named functions for TurboWarp.                             | 2026-10-21 | 2026-11-29   |
| [Sense Color](SenseColor) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/sensecolor)](https://marketplace.sdisk.us/@sandisk/sensecolor)           | Reports the average color under a sprite, with a cached backdrop.                               | 2026-10-21 | 2026-11-29   |
| [Comment Blocks](CommentBlocks) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/commentblocks)](https://marketplace.sdisk.us/@sandisk/commentblocks)                | Comment blocks that hold a note and do nothing.                                                 | 2026-10-03 | 2026-11-29   |
| [SandUI](SandUI) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/sandui)](https://marketplace.sdisk.us/@sandisk/sandui)                            | Stage-bound panels, buttons, sliders, inputs, dropdowns, progress bars and canvas rendering.      | 2026-11-29 | 2026-11-29   |
| [Terminal Bridge](TerminalBridge) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/terminalbridge)](https://marketplace.sdisk.us/@sandisk/terminalbridge)                | Runs persistent shell commands through a local Python bridge.                                    | 2026-12-03 | 2026-12-10   |
| [VM Tools](VMTools) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/vmtools)](https://marketplace.sdisk.us/@sandisk/vmtools)                 | VM introspection, frame capture, and cross-mod compatibility tools.                             | 2026-11-29 | 2026-11-29   |
| [Drive VFS](DriveVFS) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/drivevfs)](https://marketplace.sdisk.us/@sandisk/drivevfs) | Encrypted virtual filesystem with drives, mounts, folders, files, links, locks, authentication and import/export. | 2026-12-04 | 2026-12-04 |
| [Fetch](Fetch) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/fetch)](https://marketplace.sdisk.us/@sandisk/fetch) | Fetch URLs with methods, headers, bodies, response inspection and utilities. | 2026-12-07 | 2026-12-07 |
| [Assets](Assets) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/assets)](https://marketplace.sdisk.us/@sandisk/assets) | Load, keep, replace and export sprites, costumes, sounds and whole projects. | 2026-12-07 | 2026-12-07 |
| [Pens and Tablets](PenTablet) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/pentablet)](https://marketplace.sdisk.us/@sandisk/pentablet) | Pen and touch input from a drawing tablet through PadStation's localhost event store. | 2026-12-09 | 2026-12-09 |
| [AsmBlocks](AsmBlocks) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/asmblocks)](https://marketplace.sdisk.us/@sandisk/asmblocks) | Custom WebAssembly functions with variable and list passthrough. The set wat compiler url block runs JavaScript from the address the project gives. | 2026-12-22 | 2026-12-31   |
| [Unkernel Linux](UnkernelLinux) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/unkernellinux)](https://marketplace.sdisk.us/@sandisk/unkernellinux) | unkernel Linux VM with OPFS disks, snapshots, CLI, mouse, keyboard, sound, microphone, camera, framebuffer and named distro blocks. The set linux vm url block runs JavaScript from the address the project gives. | 2026-12-31 | 2026-12-31 |
| [IndexedDB](IndexedDB) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/indexeddb)](https://marketplace.sdisk.us/@sandisk/indexeddb) | Use IndexedDB databases, stores, indexes, records, queries, search, cursors, transactions and import/export. | 2026-12-31 | 2026-12-31 |

## Build and ship

Everything goes through one script:

```sh
./extensions.sh                  # validate and build every extension into build/
./extensions.sh --publish        # build and publish to the marketplace
./extensions.sh --release        # build and make a GitHub release for HEAD
./extensions.sh --commit "msg" --push
```

Combine actions and pass `--token TOKEN` when you do not want to use the saved
`extend login` session. `--help` lists every flag.

Every extension also builds on its own with `extend build` inside its folder.

## Tests and benchmarks

Requires Node.js 22 or newer and Python 3 for the TerminalBridge server test.

```sh
npm test                 # build every extension, then run MoreMaths + extension tests
npm run bench            # standalone benchmarks for all 16 extensions
npm run --silent bench -- --json  # machine-readable benchmark output
npm run bench:compare -- --baseline .bench-baseline
```

`npm run bench:compare` needs a built baseline worktree; see
[PERFORMANCE.md](PERFORMANCE.md) for setup, representative before/after
results, accuracy snapshots, known tradeoffs and what was not measured.

## Site

`index.html` is the dark landing page served by GitHub Pages at
https://exts.sdisk.us. It links every extension to the marketplace, its source,
and the Git repository where users can get the repo and extension files.
