# Unkernel Linux

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/unkernellinux)](https://marketplace.sdisk.us/@sandisk/unkernellinux)

An [unkernel](https://github.com/pithings/unkernel) browser Linux VM with OPFS disks, snapshots, CLI, mouse, keyboard, sound, microphone, camera, framebuffer and named distro blocks.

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

Guest networking is on by default. The VM gets a network device with DHCP
and DNS. Guest TCP and DNS go through these public Wisp proxies, raced for
the first connection: `wss://wisp.freewisp.org/`, `wss://wisp.mercurywork.shop/`
and `wss://wisp.webmc.xyz/`. Plain HTTP passes through the proxy; HTTPS stays
encrypted to the destination. Wisp gives names placeholder addresses in
`198.18.0.0/15` and resolves them at connect time. Snapshot restore adds the
network device only when the snapshot was saved with one.

No distro image installs a window manager by default; they are console
images. `linux wm start command` reads the name of the running distro and
returns a shell command that installs a window manager when missing, then
starts it on display `:0`. It uses Fluxbox on Alpine, Arch, Debian, Ubuntu
and `debian:docker`, and Tiny Core's FLWM on `core`. Run the command in the
Linux terminal (`linux run line`) because the first install can take longer
than the 30 second timeout of `linux exec`. The command waits for DNS and
sets a fallback static guest address (`10.0.2.15`), gateway (`10.0.2.2`) and
DNS (`10.0.2.3`) if DHCP has not set the default route or
`/etc/resolv.conf`. It uses `sudo` or `doas` when the image user is not root.
It installs the framebuffer video driver and evdev input
driver, or uses libinput on Tiny Core, so Xorg draws on `/dev/fb0` and opens
the VM keyboard, mouse and tablet. Tiny Core has no udevd, so the command
writes small udev database entries for the VM input devices before Xorg
starts; without them libinput refuses the devices. The window manager draws
on the VM framebuffer; use `linux image out` to see it and the mouse/keyboard
blocks to control it.

The browser SDK is downloaded on first boot from
`https://cdn.jsdelivr.net/npm/unkernel@0.3.0-261211-8c60aa6/dist/web.mjs`.
The extension fetches that exact file, checks its SHA-256 hash
(`ccdec27a04d1ad6439ed2aafce2cef2943b85384b41242b6c2c3cb739185fc90`) and
runs it only if the hash matches. Source and review copy:
<https://github.com/pithings/unkernel> (npm package
`unkernel@0.3.0-261211-8c60aa6`).

The SDK downloads these files itself from the same jsDelivr package path:

- `dist/_chunks/core.mjs` (and `dist/_chunks/client.mjs` when needed)
- `dist/unkernel.wasm` (the Linux kernel wasm module, about 13 MB)
- `dist/_chunks/vk-host.mjs`, `dist/_chunks/vk-shader.mjs`, `dist/virgl.mjs`,
  `dist/virgl.wasm` and `dist/kwvk-naga.wasm` only when a guest uses the
  optional graphics path
- the distro images and Wisp network servers listed above

`set linux vm url [url]` runs JavaScript from the address the project gives,
without a hash check. If the URL is a distro image (`.erofs`, `unoci.dev` or
a GitHub release asset), the block keeps the SDK URL and remembers the image
for `boot linux vm` when `distro` is empty, so
`set linux vm url [linux distro [name] url]` also works.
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

- `linux image out as [png/jpeg/webp/ppm/json/rgba-base64]` returns a data URL
  for image types. `json` returns `{width, height, data}` with an RGBA byte
  array (kept for compatibility). `rgba-base64` returns a smaller JSON object
  `{width, height, encoding:"base64", format:"rgba", data}` for large frames.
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
