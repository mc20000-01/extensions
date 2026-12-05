# extensions

TurboWarp, PenguinMod and MistWarp extensions.

**Site:** https://exts.sdisk.us

| Extension                           | What it does                                                                                    | Started    | Last updated |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | ---------- | ------------ |
| [Advanced Timers](AdvancedTImers) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/advancedtimers)](https://marketplace.sdisk.us/@sandisk/advancedtimers)   | Named timers on `performance.now()`, reported in s, ms, µs or ns.                               | 2026-10-21 | 2026-11-29   |
| [More Maths](moremaths) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/moremaths)](https://marketplace.sdisk.us/@sandisk/moremaths)             | 583 blocks of advanced maths: trigonometry, statistics, units, distributions, physics and more. | 2026-10-21 | 2026-11-29   |
| [Optomised Blocks](OptomisedBlocks) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/optomisedblocks)](https://marketplace.sdisk.us/@sandisk/optomisedblocks) | `all at once`, `at end of frame` and named functions for TurboWarp.                             | 2026-10-21 | 2026-11-29   |
| [Sense Color](SenseColor) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/sensecolor)](https://marketplace.sdisk.us/@sandisk/sensecolor)           | Reports the average color under a sprite, with a cached backdrop.                               | 2026-10-21 | 2026-11-29   |
| [Comments](comments) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/comments)](https://marketplace.sdisk.us/@sandisk/comments)                | Comment blocks that hold a note and do nothing.                                                 | 2026-10-03 | 2026-11-29   |
| [UI](ui) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/ui)](https://marketplace.sdisk.us/@sandisk/ui)                            | Stage-bound panels, buttons, sliders, inputs, dropdowns, progress bars and canvas rendering.      | 2026-11-29 | 2026-11-29   |
| [Terminal](Terminal) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/terminal)](https://marketplace.sdisk.us/@sandisk/terminal)                | Runs persistent shell commands through a local Python bridge.                                    | 2026-12-03 | 2026-12-03   |
| [VM Tools](VMTools) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/vmtools)](https://marketplace.sdisk.us/@sandisk/vmtools)                 | VM introspection, frame capture, and cross-mod compatibility tools.                             | 2026-11-29 | 2026-11-29   |
| [Drives](Drives) [![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/drives)](https://marketplace.sdisk.us/@sandisk/drives) | Encrypted virtual filesystem with drives, mounts, folders, files, links, locks, authentication and import/export. | 2026-12-04 | 2026-12-04 |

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

## Site

`index.html` is the dark landing page served by GitHub Pages at
https://exts.sdisk.us. It links every extension to the marketplace, its source,
and its latest release download.
