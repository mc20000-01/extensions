import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

// Minimal wasm module: (module (func (export "main") (result f64) f64.const 42))
const WASM_BYTES = [
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7c,
  0x03, 0x02, 0x01, 0x00,
  0x07, 0x08, 0x01, 0x04, 0x6d, 0x61, 0x69, 0x6e, 0x00, 0x00,
  0x0a, 0x0d, 0x01, 0x0b, 0x00, 0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x45, 0x40, 0x0b,
];

await test("AsmBlocks", async (t) => {
  const env = await loadExtension("AsmBlocks", {
    globals: { WebAssembly },
  });
  const ext = env.instance;

  ext.defineWasm({
    NAME: "answer",
    IN_VARS: "",
    OUT_VARS: "",
    IN_LISTS: "",
    OUT_LISTS: "",
  });
  ext.wasmCode({ CODE: JSON.stringify(WASM_BYTES) });
  await ext.endWasm();
  t.eq(ext.lastAsmError(), "", "compiles binary wasm");
  t.eq(ext.hasWasmFunction({ NAME: "answer" }), true, "defined function present");
  t.deepEq(JSON.parse(ext.listWasmFunctions()), ["answer"], "list functions");

  const value = JSON.parse(ext.callWasmValue({ NAME: "answer", IN_VARS: "", IN_LISTS: "" }));
  t.eq(value.returnValue, 42, "return value");
  t.eq(ext.returnValue(), 42, "last return value block");
  t.eq(ext.lastAsmError(), "", "call without error");
  t.eq(ext.callWasmValue({ NAME: "missing", IN_VARS: "", IN_LISTS: "" }), "", "missing returns empty");
  t.ok(ext.lastAsmError().includes("no wasm function"), "missing sets error");

  ext.deleteWasm({ NAME: "answer" });
  t.eq(ext.hasWasmFunction({ NAME: "answer" }), false, "deleted function gone");

  ext.clearWasmFunctions();
  t.deepEq(JSON.parse(ext.resultAll()), {
    function: "",
    vars: {},
    lists: {},
    returnValue: "",
    logs: [],
  }, "clear result state");
  ext.setWatUrl({ URL: "https://example.test/wat.js" });
  env.close();
});
