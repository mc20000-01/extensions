export function defineWasm(args) {
  wasmLastError = "";
  wasmPending = {
    name: Cast.toString(args.NAME).trim() || "function",
    inVars: parseNames(args.IN_VARS),
    outVars: parseNames(args.OUT_VARS),
    inLists: parseNames(args.IN_LISTS),
    outLists: parseNames(args.OUT_LISTS),
    source: "",
    instance: null,
    ready: false,
    error: "",
  };
}

export function wasmCode(args) {
  if (!wasmPending) {
    wasmLastError = "no active define wasm block";
    return;
  }
  const code = Cast.toString(args.CODE);
  wasmPending.source +=
    (wasmPending.source && !wasmPending.source.endsWith("\n") ? "\n" : "") + code;
  wasmLastError = "";
}

export async function wasmCodeFrom(args) {
  try {
    if (!wasmPending) throw new Error("no active define wasm block");
    const source = Cast.toString(args.SOURCE).trim();
    if (!source) throw new Error("empty wasm source");
    let text;
    if (/^https?:\/\//i.test(source) || source.startsWith("data:")) {
      const response = await Scratch.fetch(source);
      if (!response.ok) {
        throw new Error(`could not download wasm source: HTTP ${response.status}`);
      }
      text = await response.text();
    } else {
      const list = findScratchList(source);
      if (list) {
        text = Array.from(list.value || [])
          .map((item) => String(item))
          .join("\n");
      } else {
        text = source;
      }
    }
    wasmPending.source +=
      (wasmPending.source && !wasmPending.source.endsWith("\n") ? "\n" : "") + text;
    wasmLastError = "";
  } catch (err) {
    wasmLastError = errText(err);
  }
}

export async function endWasm() {
  const pending = wasmPending;
  if (!pending) {
    wasmLastError = "no active define wasm block";
    return;
  }
  wasmPending = null;
  if (!pending.source.trim()) {
    wasmLastError = "no wasm code in definition";
    return;
  }
  try {
    const record = { ...pending, instance: null, ready: false, error: "" };
    await compileRecord(record);
    WASM_FUNCS.set(record.name, record);
    wasmLastError = "";
  } catch (err) {
    wasmLastError = errText(err);
  }
}

export function callWasm(args) {
  try {
    runDefinedWasm(
      Cast.toString(args.NAME).trim(),
      args.IN_VARS,
      args.IN_LISTS,
    );
    wasmLastError = "";
  } catch (err) {
    wasmLastError = errText(err);
  }
}

export function callWasmValue(args) {
  try {
    const result = runDefinedWasm(
      Cast.toString(args.NAME).trim(),
      args.IN_VARS,
      args.IN_LISTS,
    );
    wasmLastError = "";
    return JSON.stringify(result);
  } catch (err) {
    wasmLastError = errText(err);
    return "";
  }
}

export function resultVar(args) {
  const name = Cast.toString(args.VAR);
  if (Object.prototype.hasOwnProperty.call(wasmLastResults.vars, name)) {
    return wasmLastResults.vars[name];
  }
  return "";
}

export function resultList(args) {
  const name = Cast.toString(args.LIST);
  const list = wasmLastResults.lists[name];
  return JSON.stringify(Array.isArray(list) ? list : []);
}

export function resultListItem(args) {
  const name = Cast.toString(args.LIST);
  const list = wasmLastResults.lists[name];
  if (!Array.isArray(list)) return "";
  const index = Math.floor(Cast.toNumber(args.INDEX)) - 1;
  if (index < 0 || index >= list.length) return "";
  return list[index];
}

export function resultAll() {
  return JSON.stringify(wasmLastResults);
}

export function returnValue() {
  const value = wasmLastResults.returnValue;
  if (value === undefined || value === null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

export function lastAsmError() {
  return wasmLastError;
}

export function listWasmFunctions() {
  return JSON.stringify(Array.from(WASM_FUNCS.keys()));
}

export function hasWasmFunction(args) {
  return WASM_FUNCS.has(Cast.toString(args.NAME).trim());
}

export function deleteWasm(args) {
  WASM_FUNCS.delete(Cast.toString(args.NAME).trim());
}

export function clearWasmFunctions() {
  WASM_FUNCS.clear();
  wasmPending = null;
  wasmLastResults = {
    function: "",
    vars: {},
    lists: {},
    returnValue: "",
    logs: [],
  };
  wasmLastError = "";
}

export function setWatUrl(args) {
  watCompilerUrl = Cast.toString(args.URL).trim() || DEFAULT_WAT_URL;
  watCompiler = null;
  watCompilerLoadedUrl = "";
}
