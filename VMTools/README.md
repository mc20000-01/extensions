# VM Tools

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/vmtools)](https://marketplace.sdisk.us/@sandisk/vmtools)

Unsandboxed extension for VM introspection, frame capture, embedded TurboWarp, PenguinMod and MistWarp virtual stages with autostart and variable passthrough, Fractch projects, and cross-mod compatibility.

## Features

### VM Info
- Get VM version, mod type, renderer, target count, extensions, compiler status
- Access runtime properties dynamically

### Frame Capture
- Capture current frame as PNG/JPEG/WebP/JSON/`rgba-base64`
- `json` returns `{width, height, data}` with RGBA bytes; `rgba-base64` returns
  a smaller `{width, height, encoding:"base64", format:"rgba", data}` object
- Multiple capture modes: canvas, renderer, fullscreen (reuses one canvas)
- Frame recording at configurable FPS with max frame limit

### VM Inspection
- Inspect any target (stage, sprites, clones)
- List all targets with metadata
- Get all blocks in a target with full structure
- Evaluate code in VM context safely

### Fracture Reporters (Mistium's Fracture Compatible)
- Run standardized reporters that work across mods
- Math: abs, sqrt, sin, cos, tan, log, pow, mod, round, floor, ceil
- String: length, letter, join, contains, replace
- List: length, contains, get
- VM: version, target count, clone count

### Cross-Mod Compatibility
- Check if a mod supports a feature
- Get restrictions for any mod
- Compile/Adapt extensions for target mod
- Known mod database: TurboWarp, PenguinMod, MistWarp, MetaWarp, Phosphor, Forkphorus, Scratch 3.0

## Mod Restrictions Database

| Feature | TurboWarp | PenguinMod | MistWarp | MetaWarp | Phosphor | Forkphorus | Scratch 3.0 |
|---------|-----------|------------|----------|----------|----------|------------|-------------|
| Custom Dropdowns | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Dynamic Menus | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Unsandboxed | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Compiler | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| WebGL | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Extensions | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Max Clones | 300k | 300k | 300k | 300k | 300 | 300 | 300 |
| Max Lists | 200k | 200k | 200k | 200k | 200 | 200 | 200 |

**Note**: MetaWarp cannot define dropdowns that add/remove indexes dynamically.

### Embedded VM

Embed a real virtual stage from another mod on top of the current stage. A
PenguinMod project can open a TurboWarp/PenguinMod/MistWarp stage, and the
embedded project can use blocks from that target VM.

- `boot [MOD] vm with project [PROJECT] at x [X] y [Y] size [W] x [H] pass vars [VARS] pass lists [LISTS]` opens a
  virtual stage. `PROJECT` accepts an https URL to an `.sb3` or `project.json`,
  raw project JSON (with a `targets` array), or Fractch text. An empty input
  opens a small blank project. Positions and sizes use Scratch stage pixels.
- `boot [MOD] vm with fractch [CODE] at x [X] y [Y] size [W] x [H] pass vars [VARS] pass lists [LISTS]` compiles
  [Fractch](https://github.com/Mistium/FRACTCH) text and runs it. Source is
  loaded from the pinned Mistium/FRACTCH browser build on jsDelivr.
- `run in [MOD] vm with vars [VARS] and lists [LISTS] { }` is a C block. It
  copies the blocks inside it into a new small project and opens it in an
  embedded VM. It waits for the block body to finish, then copies the selected
  variables and lists back to the main project. Do not put hat blocks inside
  the C block.
- `embed this project in [MOD] vm at x [X] y [Y] size [W] x [H] pass vars [VARS] pass lists [LISTS]` serializes the
  current project and opens it in the chosen VM. Inline data URLs work best for
  small projects. For large projects, host the `.sb3` and use its URL.
- `load project [PROJECT] into embedded vm pass vars [VARS] pass lists [LISTS]` and `restart embedded vm` change or
  replay the current embedded project.
- `stop embedded vm`, `embedded vm running?`, `embedded vm ready?`,
  `embedded vm mod`, `embedded vm info` and `embedded vm last error` report or
  control the overlay.
- `set embedded vm url [URL]` uses a custom embed page base. `project_url` and
  `autoplay` are appended.
- `capture embedded vm stage` asks a MistWarp embedded VM for a stage image.
  Read it with `embedded vm stage image`. TurboWarp and PenguinMod embeds do not
  expose this bridge.

Every embedded VM starts automatically with the `autoplay` switch.

`VARS` and `LISTS` pass values from the main project into the embedded project
when it starts. Leave them empty or use `all` or `*` to pass all main variables
or lists. Use `none` to pass none. Use names separated by commas, pipes, or
newlines, or a JSON array, to pass only those names. For `.sb3` URLs, the file
is downloaded, updated, and loaded from a data URL. This needs CORS permission
from the URL host. If the download fails, the project loads without passthrough.
Changes in the embedded VM stay in the embedded VM.

The overlay follows the stage when the window resizes. Supported mods are
TurboWarp (`turbowarp.org/embed.html`), PenguinMod
(`studio.penguinmod.com/embed.html`) and MistWarp
(`warp.mistium.com/embed.html`). The target embed site must allow iframe
embedding.

## Usage

```
extend validate
extend build
extend dev
```

## Fracture Integration

The fracture reporters are compatible with Mistium's Fracture format and can be converted to code for any mod. The reporters run natively in the VM without external dependencies.