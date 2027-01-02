# SandUI

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/sandui)](https://marketplace.sdisk.us/@sandisk/sandui)

A stage-bound UI and rendering toolkit for TurboWarp, PenguinMod and MistWarp.
It detects the current mod, exposes stage dimensions, and places every element
in stage pixel coordinates from the top-left of the Scratch stage.

## Elements

Basic controls: `panel`, `label`, `button`, `badge`, `card`, `divider`,
`spacer`, `slider`, `progress`, `spinner`, `checkbox`, `toggle`, `radio`.

Inputs: `input` / `textbox`, `textarea`, `password`, `number`, `email`, `color`,
`date`, `time`, `file`, `dropdown`, `listbox`, `image`.

Composite widgets:
- `tabs`, `menu` and `toolbar` use `|`-separated options.
- `table` uses `;` for rows and `|` for cells. The first row is the header.
- `tree` uses `|`-separated nodes; leading `-` characters set the depth.
- `terminal` shows scrollback and an input line. Pressing Enter fires the
  submitted command through `changed?` and `value of`. Terminal output modes:
  `plain`, `ansi` (ANSI escape colors/styles, including `^[...m` caret escapes),
  `ansi-caret` (alias for caret-escaped ANSI logs), `html` (sanitized basic markup),
  and `color` (`[red]text[/red]` / `[ #00ff88 ]...[/]` style tags).
- `modal` is a titled dialog with a close button.

Options for `dropdown`, `listbox`, `radio`, `tabs`, `menu`, `toolbar`, `table`
and `tree` can be replaced with `set [ID] options [OPTIONS]`, or the dedicated
`set table` / `set tree` blocks.

## Blocks

- `set [ID] text to [TEXT]` replaces text, terminal output, table/tree data or
  choice options.
- `append [TEXT] to [ID]` appends to terminals, textareas, tables, trees and
  listbox options.
- `clear terminal [ID]` empties terminal scrollback.
- `set terminal [ID] mode [MODE]` switches terminal rendering to `plain`,
  `ansi`, `ansi-caret`, `html`, or `color`.
- `set terminal [ID] max lines [COUNT]` limits terminal retention (default
  500 lines; `0` removes the limit). Older lines and their DOM nodes are
  removed together, and appends batch scroll updates.
- `move [ID] to [X] [Y] size [W] x [H]` repositions and resizes an element.
- `set [ID] enabled [ENABLED]` disables controls and fades the element.
- `show tooltip [TEXT] at [X] [Y] for [SECONDS] sec` places a temporary
  tooltip in stage coordinates.

Interactive types report through `value of [ID]` and `[ID] changed?`; panels
and buttons also work with `panel [ID] clicked?`. `show [ID]` and `hide [ID]`
change visibility without removing the element.

Canvas shapes, text and toast notifications are anchored to the stage too.
In TurboWarp, PenguinMod and MistWarp the overlay uses the renderer's stage
overlay layer, so it sits above the stage and sprites, below monitors, dragged
sprites and editor dialogs, and is clipped to the stage. It scales with the
stage and follows it when its size or position changes. Other editors use a
fixed overlay that follows the stage canvas. All blocks run unsandboxed.

    extend validate
    extend build
    extend dev
    extend publish
