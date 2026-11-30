# Optimised Blocks

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/optomisedblocks?theme=light&size=compact" width="360" height="80" title="Optomised Blocks" loading="lazy" style="border:0;max-width:100%"></iframe>

Unsandboxed TurboWarp extension.

- `all at once { }` runs its contents like `if <1 = 1>`. This is the old Scratch 2 block, which is hidden in the palette but still in the VM.
- `at end of frame { }` stores its contents and runs them after every main script has finished for the frame, just before the redraw.
- Named functions: `add blocks to function [name] { }` stores blocks (they are not run in place), `run function [name] [now|at end of frame]` runs them now or defers to end of frame, and `run function [name] at end of frame` defers the run. Remove blocks with `remove block [N] of function [name]` or `remove blocks [A] to [B] of function [name]`, count with `block count in [name]`.
- Function Definition Helpers: `add blocks to function [name] in this definition`, `remove block [N] of function [name] in this definition`, `clear function [name] in this definition` - these work inside custom block definitions to modify functions.

Each function is a private block container, so TurboWarp compiles it once and reuses the result until the function changes. `clear function [name]` before re-running an `add` script, otherwise the blocks are added again.

Function names use string inputs (not menus), so they work in every VM including Phosphor, PenguinMod, etc.

Limits: custom blocks (`define`) can't be called inside a function, functions are not saved with the project, and deferred code can't hand results back to the script that queued it in the same frame.

    extend validate
    extend build
    extend dev