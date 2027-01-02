# AsmBlocks

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/asmblocks)](https://marketplace.sdisk.us/@sandisk/asmblocks)

Custom WebAssembly functions with variable and list passthrough.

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

WAT text is compiled with WABT 1.0.39. On first use the extension fetches
`https://cdn.jsdelivr.net/npm/wabt@1.0.39/+esm`, checks its SHA-256 hash
(`60e0d6f842b0dc4148d0b995dc61cbbdd8f9fc2ad15239fc5f68fb3c4e8548f0`) and runs
it only if the hash matches. The wabt ESM file does not download other files.
WABT source: <https://github.com/WebAssembly/wabt>.

`set wat compiler url [url]` runs JavaScript from the address the project
gives, without a hash check. Use it only for a WABT build or self-hosted copy
that you trust.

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

## Build

    extend validate
    extend build
    extend dev
