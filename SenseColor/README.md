# Sense Color

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/sensecolor?theme=light&size=compact" width="360" height="80" title="Sense Color" loading="lazy" style="border:0;max-width:100%"></iframe>

TurboWarp extension with one reporter, `color under me`. It returns the
average hex color of the pixels under the sprite. Pixels offstage are not
counted. It works for clones.

The stage backdrop is cached in 2x2 px cells and filled in while the project
is idle (frame interval and script time are used to decide). Sprites and pen
layers above the backdrop are blended on every call.

Other blocks: `cache coverage %` and `clear color cache`.

Loads unsandboxed only.

    extend validate
    extend build        # dist/extension.js
    extend dev          # rebuild on save, serves the extension for TurboWarp
