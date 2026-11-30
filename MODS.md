# Scratch Mod Compatibility Reference

This document lists all major Scratch 3.0 mods and their capabilities/restrictions for extension development.

## Major Mods

### 1. TurboWarp (TW)
- **Website**: https://turbowarp.org
- **GitHub**: https://github.com/TurboWarp/turbowarp
- **Type**: High-performance Scratch 3.0 fork with compiler
- **Key Features**:
  - JIT compiler (60+ fps)
  - Unsandboxed extensions support
  - Custom dropdowns with dynamic items
  - WebGL renderer
  - 300,000+ clones
  - 200,000+ list items
  - Load extensions from URL
  - Dark mode, addons

### 2. PenguinMod (PM)
- **Website**: https://penguinmod.com
- **GitHub**: https://github.com/PenguinMod/PenguinMod
- **Type**: Feature-rich Scratch 3.0 fork
- **Key Features**:
  - Compiler support
  - Unsandboxed extensions
  - Custom dropdowns
  - WebGL + Canvas2D
  - Many built-in extensions
  - Custom blocks with types
  - Cloud variables (self-hosted)
  - 300,000+ clones

### 3. MetaWarp (MW)
- **Website**: https://metawarp.org
- **GitHub**: https://github.com/MetaWarp/MetaWarp
- **Type**: Lightweight TurboWarp-based fork
- **Key Features**:
  - Based on TurboWarp
  - **NO custom dropdowns** (cannot define dropdowns that add/remove indexes)
  - **NO dynamic menus**
  - Unsandboxed support
  - WebGL renderer
  - 300,000+ clones
  - Lightweight

### 4. Phosphor
- **Website**: https://phosphor.github.io
- **GitHub**: https://github.com/phosphor/phosphor
- **Type**: Scratch 3.0 player (read-only)
- **Key Features**:
  - **NO unsandboxed extensions**
  - **NO custom dropdowns**
  - **NO dynamic menus**
  - **NO compiler**
  - **NO WebGL** (Canvas2D only)
  - **NO extensions**
  - 300 clones max
  - 200 list items max
  - Project player only

### 5. Forkphorus
- **Website**: https://forkphorus.github.io
- **GitHub**: https://github.com/forkphorus/forkphorus
- **Type**: Phosphor fork with more features
- **Key Features**:
  - **NO unsandboxed extensions**
  - **NO custom dropdowns**
  - **NO dynamic menus**
  - **NO compiler**
  - **NO WebGL** (Canvas2D only)
  - **NO extensions**
  - 300 clones max
  - 200 list items max
  - Better project loading

### 6. Scratch 3.0 (Official)
- **Website**: https://scratch.mit.edu
- **GitHub**: https://github.com/LLK/scratch-vm, https://github.com/LLK/scratch-gui
- **Type**: Official Scratch 3.0
- **Key Features**:
  - **NO unsandboxed extensions**
  - **NO custom dropdowns**
  - **NO dynamic menus**
  - **NO compiler**
  - **NO WebGL** (Canvas2D only)
  - **NO external extensions** (only official)
  - 300 clones max
  - 200 list items max
  - Cloud variables (official only)

### 7. Other Notable Mods
- **Gobo** - https://gobo.zzls.xyz - Educational fork
- **Cobalt** - https://cobalt.sarthology.com - Modern UI
- **Snapp** - https://snapp.berkeley.edu - Snap!-inspired
- **Blockly/Scratch** - Various Blockly-based

## Feature Matrix

| Feature | TW | PM | MW | Phosphor | Forkphorus | Scratch 3.0 |
|---------|----|----|----|----------|------------|-------------|
| Compiler | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Unsandboxed Extensions | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Custom Dropdowns | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Dynamic Menus | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| WebGL Renderer | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| External Extensions | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Max Clones | 300k | 300k | 300k | 300 | 300 | 300 |
| Max List Items | 200k | 200k | 200k | 200 | 200 | 200 |
| Cloud Variables | ✅* | ✅* | ✅* | ❌ | ❌ | ✅ (official) |
| Custom Block Types | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Dark Mode | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Addons/Plugins | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |

*Self-hosted or via extensions

## Extension Development Guidelines

### For Maximum Compatibility (All Mods)
1. Use only sandboxed APIs
2. No custom dropdowns - use static menus
3. No dynamic menu updates
4. No WebGL-specific code
5. Keep clone/list limits low (300/200)
6. No compiler-specific optimizations

### For TurboWarp + PenguinMod + MetaWarp
1. Unsandboxed extensions OK
2. Custom dropdowns OK (except MetaWarp)
3. Dynamic menus OK (except MetaWarp)
4. WebGL OK
5. High clone/list limits

### MetaWarp Specific Restrictions
- **Cannot define dropdowns that add/remove indexes**
- Menu items must be static at build time
- Use `acceptReporters: true` with string inputs instead
- Example: Use `type: string` + `menu: "myMenu"` where menu items are fixed

### Phosphor/Forkphorus/Scratch 3.0
- Extensions must be sandboxed
- No access to VM internals
- No custom renderers
- Limited to official block types

## Fracture / Reporter Standardization

Mistium's Fracture provides a standardized reporter format that works across mods. VM Tools includes built-in fracture reporters that can be converted to any mod's format.

### Supported Fracture Reporters
- Math: `abs`, `sqrt`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `ln`, `log`, `epow`, `pow`, `mod`, `round`, `floor`, `ceil`
- String: `length`, `letter`, `join`, `contains`, `replace`
- List: `listLength`, `listContains`, `listGet`
- VM: `vmVersion`, `targetCount`, `cloneCount`

## GitHub Repositories for Reference

- TurboWarp: https://github.com/TurboWarp/turbowarp
- PenguinMod: https://github.com/PenguinMod/PenguinMod
- MetaWarp: https://github.com/MetaWarp/MetaWarp
- Phosphor: https://github.com/phosphor/phosphor
- Forkphorus: https://github.com/forkphorus/forkphorus
- Scratch VM: https://github.com/LLK/scratch-vm
- Scratch GUI: https://github.com/LLK/scratch-gui
- Mistium's Fracture: https://github.com/mistium/fracture (if exists)