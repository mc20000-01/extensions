# Optimised Blocks

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/optomisedblocks)](https://marketplace.sdisk.us/@sandisk/optomisedblocks)

Unsandboxed TurboWarp extension for compiled functions and run order blocks.

- `all at once { }` runs its contents like `if <1 = 1>`.
- `at end of frame { }` stores its contents and runs them after every main
  script has finished for the frame, just before the redraw.
- Named functions:
  - `add blocks to function [name] { }` stores blocks (they are not run in
    place).
  - `run function [name] [now|eof|warp]` runs them now, at end of frame, or in
    warp mode. `now` is normal speed. `warp` keeps running loop yields until
    the function finishes (up to 500 ms), so maths and logic loops do not spend
    a frame on each pass. Use `warp` for 3D calculations and other tight work.
  - `run function [name] [count] times [now|eof|warp]` repeats the call. The
    calls run synchronously when possible, with no per-call Scratch block cost.
  - `run function [name] at end of frame` defers one run.
  - `remove block [N] of function [name]` and
    `remove blocks [A] to [B] of function [name]` edit the block list.
  - `block count in [name]` reports the number of stored statements.
  - `list functions` reports all names, one per line. `delete function [name]`
    removes a function and frees its compiled code.
- Function Definition Helpers: `add blocks to function [name] in this
  definition`, `remove block [N] of function [name] in this definition`, and
  `clear function [name] in this definition` work inside custom block
  definitions.
- `set default run mode for [name] to [now|eof|warp]` sets the mode used when
  no mode is given.

Each function is a private block container, so TurboWarp compiles it once and
reuses it until the function changes. Finished threads are recycled, and
repeated calls reuse the same compiled code. `clear function [name]` before
re-running an `add` script, otherwise the blocks are added again.

Function names use string inputs (not menus), so they work in every VM,
including Phosphor and PenguinMod.

Limits: custom blocks (`define`) can't be called inside a function, functions
are not saved with the project, and deferred code can't hand results back to
the script that queued it in the same frame.

    extend validate
    extend build
    extend dev
