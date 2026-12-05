# VM Tools

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/vmtools)](https://marketplace.sdisk.us/@sandisk/vmtools)

Unsandboxed TurboWarp extension for VM introspection, frame capture, and cross-mod compatibility.

## Features

### VM Info
- Get VM version, mod type, renderer, target count, extensions, compiler status
- Access runtime properties dynamically

### Frame Capture
- Capture current frame as PNG/JPEG/WebP/JSON
- Multiple capture modes: canvas, renderer, fullscreen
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
- Known mod database: TurboWarp, PenguinMod, MetaWarp, Phosphor, Forkphorus, Scratch 3.0

## Mod Restrictions Database

| Feature | TurboWarp | PenguinMod | MetaWarp | Phosphor | Forkphorus | Scratch 3.0 |
|---------|-----------|------------|----------|----------|------------|-------------|
| Custom Dropdowns | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Dynamic Menus | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Unsandboxed | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Compiler | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| WebGL | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Extensions | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Max Clones | 300k | 300k | 300k | 300 | 300 | 300 |
| Max Lists | 200k | 200k | 200k | 200 | 200 | 200 |

**Note**: MetaWarp cannot define dropdowns that add/remove indexes dynamically.

## Usage

```
extend validate
extend build
extend dev
```

## Fracture Integration

The fracture reporters are compatible with Mistium's Fracture format and can be converted to code for any mod. The reporters run natively in the VM without external dependencies.