# extensions

TurboWarp, PenguinMod and MistWarp extensions.

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/advancedtimers?theme=light&size=compact" width="360" height="80" title="Advanced Timers" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/moremaths?theme=light&size=compact" width="360" height="80" title="More Maths" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/optomisedblocks?theme=light&size=compact" width="360" height="80" title="Optomised Blocks" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/sensecolor?theme=light&size=compact" width="360" height="80" title="Sense Color" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/comments?theme=light&size=compact" width="360" height="80" title="Comments" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/ui?theme=light&size=compact" width="360" height="80" title="UI" loading="lazy" style="border:0;max-width:100%"></iframe>
<iframe src="https://marketplace.sdisk.us/embed/@sandisk/terminal?theme=light&size=compact" width="360" height="80" title="Terminal" loading="lazy" style="border:0;max-width:100%"></iframe>

| Extension                           | What it does                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Advanced Timers](AdvancedTImers)   | Named timers on `performance.now()`, reported in s, ms, µs or ns.                               |
| [More Maths](moremaths)             | 583 blocks of advanced maths: trigonometry, statistics, units, distributions, physics and more. |
| [Optomised Blocks](OptomisedBlocks) | `all at once`, `at end of frame` and named functions for TurboWarp.                             |
| [Sense Color](SenseColor)           | Reports the average color under a sprite, with a cached backdrop.                               |
| [Comments](comments)                | Comment blocks that hold a note and do nothing.                                                 |
| [UI](ui)                            | Stage-bound panels, buttons, sliders, inputs, dropdowns, progress bars and canvas rendering.      |
| [Terminal](Terminal)                | Runs persistent shell commands through a local Python bridge.                                    |

Build one of them with `extend build` in its folder, or build everything with
`./build-all.sh`. `./make-all.sh --authed -m "message"` (or `--token TOKEN`
instead of `--authed`) builds and publishes every extension, then commits and
pushes.
