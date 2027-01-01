# AsmBlocks

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/asmblocks)](https://marketplace.sdisk.us/@sandisk/asmblocks)

Custom WebAssembly functions with variable and list passthrough, plus an
[unkernel](https://github.com/pithings/unkernel) Linux VM in the same extension.

## WebAssembly functions

Define a function under any hat block with three command blocks:

```text
define wasm [add] pass in vars [a, b] pass out vars [sum] pass in lists [] pass out lists []
wasm code [(module (func (export "main") (param f64 f64) (result f64) local.get 0 local.get 1 f64.add))]
end wasm
```

`define wasm` stores the name, input/output variable names and input/output
list names. Names are separated by commas, pipes or newlines, or given as a
JSON array. `wasm code` adds WebAssembly text (WAT) or bytes. `end wasm` compiles
and registers the function.

Use `run wasm [name] with vars [...] and lists [...]` to call a function, or
`call wasm ...` to get a JSON result. Read outputs with:

- `wasm output var [name]`
- `wasm output list [name]` (JSON array)
- `wasm output list [name] item [index]` (1-based)
- `wasm return value`
- `wasm last result` (JSON object)
- `wasm last error`

Input variables are passed as numbers in declared order. An exported return
value fills the first output variable, unless the module already set it. The
module can export `main`, `run`, the function name, or any first function.

### Accepted source

- WAT text, for example `(module (func (export "main") (result f64) f64.const 42))`
- Base64 WebAssembly bytes, with or without a `base64:` prefix
- A JSON byte array such as `[0,97,115,109,...]`
- `wasm code from [source]` also accepts an https URL, a data URL, or the name
  of a Scratch list whose lines are the source

WAT text is compiled with WABT, loaded on first use from
`https://cdn.jsdelivr.net/npm/wabt@1.0.39/+esm`. Use `set wat compiler url [url]` to use another
WABT build or a self-hosted copy.

### Host imports for passthrough

Modules can import helpers from `env`, `asm` or `asmblocks`. The import names
are the same in all three. Indexes are 0-based.

| Import | Signature | Meaning |
| --- | --- | --- |
| `var_in`, `in_var`, `get_var` | `(i32) -> f64` | Read an input variable as a number |
| `var_out`, `out_var`, `set_var` | `(i32, f64)` | Write an output variable |
| `var_out_text` | `(i32, i32, i32)` | Write an output variable from memory `(index, ptr, len)` |
| `list_in_len` | `(i32) -> i32` | Length of an input list |
| `list_in_get` | `(i32, i32) -> f64` | Read an input list item as a number |
| `list_in_text_len` / `list_in_text_byte` | `(i32, i32) -> i32` / `(i32, i32, i32) -> i32` | Read an input list item as UTF-8 bytes |
| `list_out_clear` | `(i32)` | Clear an output list |
| `list_out_push` | `(i32, f64)` | Push a number to an output list |
| `list_out_push_text` | `(i32, i32, i32)` | Push UTF-8 text from memory to an output list |
| `log` / `host_log` | `(i32, i32)` | Add UTF-8 text to `wasm last result` logs |

Text helpers read from the module's exported `memory`, or from the imported
`env.memory` when the module does not export one.

Input variables accept comma or newline separated values, or a JSON array.
Input lists accept comma separated Scratch list names, a single JSON array for
one list, a JSON array of arrays, or a JSON object keyed by declared list name.

Other blocks: `wasm functions` (JSON names), `wasm function [name] defined?`,
`delete wasm [name]`, `clear wasm functions`.

## unkernel Linux VM

`boot linux vm memory [512] MB display [640] x [480] distro [url]` starts an
[unkernel](https://github.com/pithings/unkernel) browser VM. Leave `distro`
empty for the base BusyBox shell. A distro image URL needs an http(s) server
that supports range requests.

`distro` accepts a URL or a known name:

- `alpine` and `debian` from the unkernel release for this SDK version
- `arch` from the Arch Linux ARM image in the [unkernel PR](https://github.com/pithings/unkernel/pull/58) fork release
- `core` is Tiny Core Linux 17.0 (piCore64) command-line console from a [community unkernel image release](https://github.com/jpeckenpaugh/uk-lodolite-studio/releases/tag/tinycore-v0.1)
- `ubuntu` from [unoci.dev](https://unoci.dev/), which converts OCI images on demand
- `debian:docker` from the [unContainer registry](https://registry.uncontainer.dev/)

GitHub release links send no CORS header, so browsers cannot read them.
The extension sends GitHub distro links through the CORS mirrors
`https://gh-proxy.com/` and `https://gh-proxy.org/` first. If a mirror
fails, the boot retries the next mirror, then the direct URL, then the
unoci.dev image for `alpine` or `debian`.

`all distros` reports the names as a JSON array
(`["alpine","arch","core","debian","debian:docker","ubuntu"]`). Use
`set linux distro [name] url [url]` to add or replace a name, and
`linux distro [name] url` to read its URL. `stop linux vm` stops it.

No distro image installs a window manager by default; they are console
images. `linux wm start command` reads the name of the running distro and
returns a shell command that installs a window manager when missing, then
starts it on display `:0`. It uses Fluxbox on Alpine, Arch, Debian, Ubuntu
and `debian:docker`, and Tiny Core's FLWM on `core`. Run the command in the
Linux terminal (`linux run line`) because the first install can take longer
than the 30 second timeout of `linux exec`. The first install needs internet
access in the VM; set up a guest network before you run it. The window
manager draws on the VM framebuffer; use `linux image out` to see it.

The browser SDK is downloaded on first boot from
`https://cdn.jsdelivr.net/npm/unkernel@0.3.0-261211-8c60aa6/dist/web.mjs`.
Use `set linux vm url [url]` to point at another copy. If the URL is a
distro image (`.erofs`, `unoci.dev` or a GitHub release asset), the block
keeps the SDK URL and remembers the image for `boot linux vm` when `distro`
is empty, so `set linux vm url [linux distro [name] url]` also works.
`linux vm running?`, `linux last error` and `linux shell running?` report
state. Boot and shell errors are also written to the Linux terminal output.

The first shell can take up to two minutes to open on large images such as
`debian:docker`. With the default disk name `kwdata`, `debian:docker` uses
the disk `kwdata-debian-docker` so its Debian overlay does not collide with
the `debian` distro when you switch between them.

### CLI in and out

- `linux exec [command]` runs `sh -c [command]` and reports stdout
- `linux exec json [command]` reports `{ok, stdout, stderr, exitCode}`
- `linux last stderr` and `linux last exit code`
- `start linux shell [80] cols [24] rows` opens a persistent pty shell
- `linux send to terminal [text]` writes text to the shell (or console)
- `linux run line [text]` writes a line to the shell, starting one if needed
- `linux console input [text]` writes to the kernel console
- `linux terminal output` returns the console and shell text
- `clear linux terminal`, `linux resize terminal [cols] cols [rows] rows`

### Mouse, keyboard and GUI

- `linux mouse [action] at x [x] y [y]`
  - Actions: `move`, `moveby`, `leftclick`, `rightclick`, `middleclick`,
    `leftdown`, `leftup`, `rightdown`, `rightup`, `middledown`, `middleup`,
    `wheelup`, `wheeldown`
  - Click and press actions move the pointer to `x`, `y` first. `moveby` moves
    by a relative offset. `move` uses the tablet when open, else the mouse.
- `linux key [tap] [Enter]` sends a keyboard key. `KEY` accepts a DOM code such
  as `KeyA`, a single letter or digit, a Linux key code number, or names such
  as `Enter`, `Space`, `Escape`, `ArrowUp`, `ShiftLeft` and `F1`.
- `linux [keyboard/mouse/tablet/display] open?`
- `linux pointer x` and `linux pointer y` report the tracked pointer position
- `release all linux input` releases held keys and buttons

### Sound, microphone and camera

These devices attach at boot. Turn them on before `boot linux vm`, because a
running VM keeps the devices it started with. Browsers ask for the microphone
and camera only when a guest program first uses them. The page needs a click,
tap or key press to start sound.

- `turn linux sound [on/off]` adds a sound card (ALSA `hw:0,0` and `/dev/dsp`)
- `linux sound state` reports `idle`, `waiting`, `running`, `unavailable` or `off`
- `resume linux sound` starts or resumes the audio output from a click
- `turn linux microphone [on/off]` adds microphone capture to the sound card
- `linux microphone state` reports `idle`, `asking`, `waiting`, `running`, `denied`, `unavailable` or `off`
- `retry linux microphone` asks for the microphone again after a refusal
- `turn linux camera [on/off]` adds a V4L2 camera at `/dev/video0`
- `linux camera state` reports `idle`, `asking`, `running`, `denied`, `unavailable` or `off`
- `retry linux camera` asks for the camera again after a refusal
- `linux media status` reports all three devices as JSON

Snapshots include the sound, microphone and camera flags and attach the same
devices when resumed.

### Images and pixels

- `linux image out as [png/jpeg/webp/ppm/json]` returns a data URL for image
  types, or JSON `{width, height, data}` for `json` (RGBA bytes)
- `linux pixel color at x [x] y [y]` returns `#rrggbb`, or empty when the pixel
  is outside the frame
- `linux frame width`, `linux frame height`, `linux frame info` (JSON)

Coordinates are 0-based pixels from the top-left of the Linux frame.

### OPFS disks

When OPFS is available, the VM boots in a dedicated worker with a persistent
`/data` disk in the origin private file system (OPFS). Without OPFS, it falls
back to an in-memory boot without a persistent disk.

- `boot linux vm memory [512] MB display [640] x [480] distro [url] opfs disk [kwdata]`
  boots with the named OPFS disk. `boot linux vm ...` uses the selected disk.
- `use linux opfs disk [name]` selects the disk for the next boot. The default
  name is `kwdata`. Only one VM can use a disk at a time.
- `linux opfs disk name` reports the selected name.
- `list linux opfs disks` reports a JSON array with `name`, `version`, `id`,
  `active`, `exists`, `complete`, `bytes` and disk identity fields when available.
- `linux opfs disk [name] info` reports one disk as JSON.
- `delete linux opfs disk [name]` removes the disk. The next boot starts again
  from the bundled template. Stop the VM before deleting its active disk.
- `linux opfs available?` and `linux opfs status` report OPFS and disk state.

### Save, shutdown and resume

Snapshots store guest RAM, CPU, devices and detachable shell sessions in OPFS.
The OPFS data disk is not copied; a resume needs the same disk, unwritten since
the snapshot. Shut down with a snapshot to free real RAM, then resume later.

- `shutdown linux vm and save to snapshot [main]` saves the snapshot to OPFS,
  then stops the VM.
- `resume linux vm from snapshot [main]` restores the snapshot and reattaches a
  saved detachable shell, if one was open.
- `linux snapshot [name] exists?` reports whether a snapshot exists.
- `list linux snapshots` reports a JSON array with saved metadata and byte size.
- `linux snapshot [name] info` reports one snapshot as JSON.
- `delete linux snapshot [name]` removes the snapshot files.

## Build

    extend validate
    extend build
    extend dev
