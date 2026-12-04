# extensions

TurboWarp, PenguinMod and MistWarp extensions.

**Site:** https://exts.sdisk.us

| Extension                           | What it does                                                                                    | Started    | Last updated |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | ---------- | ------------ |
| [Advanced Timers](AdvancedTImers)   | Named timers on `performance.now()`, reported in s, ms, µs or ns.                               | 2026-10-21 | 2026-11-29   |
| [More Maths](moremaths)             | 583 blocks of advanced maths: trigonometry, statistics, units, distributions, physics and more. | 2026-10-21 | 2026-11-29   |
| [Optomised Blocks](OptomisedBlocks) | `all at once`, `at end of frame` and named functions for TurboWarp.                             | 2026-10-21 | 2026-11-29   |
| [Sense Color](SenseColor)           | Reports the average color under a sprite, with a cached backdrop.                               | 2026-10-21 | 2026-11-29   |
| [Comments](comments)                | Comment blocks that hold a note and do nothing.                                                 | 2026-10-03 | 2026-11-29   |
| [UI](ui)                            | Stage-bound panels, buttons, sliders, inputs, dropdowns, progress bars and canvas rendering.      | 2026-11-29 | 2026-11-29   |
| [Terminal](Terminal)                | Runs persistent shell commands through a local Python bridge.                                    | 2026-12-03 | 2026-12-03   |
| [VM Tools](VMTools)                 | VM introspection, frame capture, and cross-mod compatibility tools.                             | 2026-11-29 | 2026-11-29   |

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
