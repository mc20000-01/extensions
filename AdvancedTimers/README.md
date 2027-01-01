# Advanced Timers

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/advancedtimers)](https://marketplace.sdisk.us/@sandisk/advancedtimers)

Named timers on `performance.now()`, reported in s, ms, µs or ns. Each name is
independent, so many timers can run at once.

- `start timer [NAME]` starts or restarts a timer.
- `timer [NAME] in [UNIT]` reads the time since start, or the paused total.
- `pause timer [NAME]` / `resume timer [NAME]` freeze and continue a timer.
  Use this to time work only, and ignore frame waits.
- `timer [NAME] running?` is true while the timer is running.
- `delete timer [NAME]` removes the timer and its last measurement.
- `time this as [NAME] { ... }` measures one run of the blocks and stores it.
- `time this as [NAME] averaged over [N] runs { ... }` runs the blocks N times
  and stores the average time for one run. This gives sub-tick precision when a
  task is shorter than the browser clock step.
- `last time of [NAME] in [UNIT]` reads the stored measurement.
- `high-res now in [UNIT]` is the raw monotonic clock. Subtract two values to
  measure a custom span, such as one 3D frame.
- `timer [NAME] as text`, `last time of [NAME] as text` and
  `format time [VALUE] in [UNIT] as text` pick ns, µs, ms or s automatically
  with three decimals, for example `2.417 ms`.

Unit inputs accept `s`, `ms`, `us`, `µs`, `ns`, full names and other common
abbreviations.

Browsers round `performance.now()` (about 5 µs on cross-origin isolated pages
and 100 µs elsewhere, coarser in some browsers). `performance.now()` still has
the best steady clock, and averaging many runs reduces the rounding error.

To time real block cost, run the blocks in a custom block set to run without
screen refresh. Otherwise the number includes waiting for the next frame.

    extend validate
    extend build
    extend dev
