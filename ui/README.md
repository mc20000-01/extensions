# UI

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/ui?theme=light&size=compact" width="360" height="80" title="UI" loading="lazy" style="border:0;max-width:100%"></iframe>

A stage-bound UI and rendering toolkit for TurboWarp, PenguinMod and MistWarp.
It detects the current mod, exposes stage dimensions, and places every element
in stage pixel coordinates from the top-left of the Scratch stage.

Element types: `panel`, `label`, `button`, `slider`, `checkbox`, `toggle`,
`input` / `textbox`, `textarea`, `password`, `number`, `email`, `color`, `date`,
`time`, `dropdown`, `listbox`, `radio`, `image` and `progress`. Options for
`dropdown`, `listbox` and `radio` are separated by `|` and can be replaced with
`set [ID] options [OPTIONS]`.

Interactive types report through `value of [ID]` and `[ID] changed?`; panels
and buttons also work with `panel [ID] clicked?`. `show [ID]` and `hide [ID]`
change visibility without removing the element.

Canvas shapes, text and toast notifications are anchored to the stage too, and
the overlay follows the stage when the window is resized. All blocks run
unsandboxed.

    extend validate
    extend build
    extend dev
    extend publish
