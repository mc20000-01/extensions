// Everything here is placed at the top of the built extension, so block
// handlers in src/blocks/ can use these names without imports.
export function setup() {
  const { Cast } = Scratch;
  const textDecoder = new TextDecoder();
  const textEncoder = new TextEncoder();
  const EMPTY_BYTES = new Uint8Array(0);

  const DEFAULT_WAT_URL = "https://cdn.jsdelivr.net/npm/wabt@1.0.39/+esm";
  const DEFAULT_WAT_SHA256 =
    "60e0d6f842b0dc4148d0b995dc61cbbdd8f9fc2ad15239fc5f68fb3c4e8548f0";
  const WASM_FUNCS = new Map();
  let wasmPending = null;
  let wasmLastError = "";
  let wasmLastResults = {
    function: "",
    vars: {},
    lists: {},
    returnValue: "",
    logs: [],
  };

  let watCompilerUrl = DEFAULT_WAT_URL;
  let watCompiler = null;
  let watCompilerLoadedUrl = "";

  const errText = (err) => String(err && err.message ? err.message : err);
  const bytesToHex = (bytes) => {
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
      out += bytes[i].toString(16).padStart(2, "0");
    }
    return out;
  };
  const sha256Hex = async (bytes) => {
    if (!globalThis.crypto || !globalThis.crypto.subtle) {
      throw new Error("Web Crypto is not available");
    }
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return bytesToHex(new Uint8Array(digest));
  };
  const verifyScriptHash = async (url, expectedHex) => {
    const response = await Scratch.fetch(url);
    if (!response || !response.ok) {
      const status = response ? response.status : "?";
      throw new Error(`could not download ${url}: HTTP ${status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const actual = await sha256Hex(bytes);
    if (actual !== expectedHex) {
      throw new Error(
        `SHA-256 mismatch for ${url}: expected ${expectedHex}, got ${actual}`,
      );
    }
    return bytes;
  };
  const importVerifiedScript = async (url, expectedHex) => {
    const bytes = await verifyScriptHash(url, expectedHex);
    const blobUrl = URL.createObjectURL(
      new Blob([bytes], { type: "text/javascript" }),
    );
    try {
      return await import(blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  };
  const toF64 = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };

  const parseNames = (value) => {
    const text = Cast.toString(value).trim();
    if (!text) return [];
    if (text.startsWith("[")) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          return arr.map((item) => String(item).trim()).filter(Boolean);
        }
      } catch {
        // Not JSON: fall back to separators.
      }
    }
    return text
      .split(/[\n,|]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  };

  const parseValueList = (input) => {
    const raw = Cast.toString(input);
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) return arr;
      } catch {
        // Not JSON: fall back to comma and newline separators.
      }
    }
    return raw.split(/[\n,]+/).map((part) => {
      const text = part.trim();
      if (!text) return "";
      if (text === "true") return true;
      if (text === "false") return false;
      const n = Number(text);
      return Number.isFinite(n) ? n : text;
    });
  };

  const findScratchList = (name) => {
    const runtime = Scratch.vm && Scratch.vm.runtime;
    if (!runtime) return null;
    const wanted = String(name || "").trim();
    if (!wanted) return null;
    const findInTarget = (target) => {
      if (!target) return null;
      try {
        if (typeof target.lookupVariableByNameAndType === "function") {
          const found = target.lookupVariableByNameAndType(wanted, "list");
          if (found) return found;
        }
      } catch {
        // Keep looking in the raw variable map below.
      }
      const vars = target.variables || {};
      for (const id in vars) {
        const variable = vars[id];
        if (variable && variable.type === "list" && variable.name === wanted) {
          return variable;
        }
      }
      return null;
    };
    let edit = null;
    if (runtime.getEditingTarget) {
      edit = runtime.getEditingTarget();
      const found = findInTarget(edit);
      if (found) return found;
    }
    const targets = runtime.targets || [];
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (target === edit) continue;
      const found = findInTarget(target);
      if (found) return found;
    }
    return null;
  };

  const parseInputLists = (input, record) => {
    const count = record.inLists.length;
    const blank = () => Array.from({ length: count }, () => []);
    const raw = Cast.toString(input);
    const trimmed = raw.trim();
    if (!trimmed) return blank();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          if (count <= 1) return [parsed.slice()];
          if (parsed.every(Array.isArray)) {
            const out = blank();
            parsed.slice(0, count).forEach((entry, index) => {
              out[index] = entry.slice();
            });
            return out;
          }
          const out = blank();
          out[0] = parsed.slice();
          return out;
        }
        if (parsed && typeof parsed === "object") {
          const out = blank();
          record.inLists.forEach((listName, index) => {
            const value = parsed[listName];
            if (Array.isArray(value)) out[index] = value.slice();
            else if (value !== undefined) out[index] = [value];
          });
          return out;
        }
      } catch {
        // Not JSON: fall back to list names or values.
      }
    }
    if (count <= 1) {
      const wholeList = findScratchList(trimmed);
      if (wholeList) return [Array.from(wholeList.value || [])];
      const firstPart = trimmed.split(",")[0].trim();
      const firstList = findScratchList(firstPart);
      if (firstList) return [Array.from(firstList.value || [])];
      return [parseValueList(trimmed)];
    }
    const out = blank();
    const names = trimmed
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    names.slice(0, count).forEach((listName, index) => {
      const list = findScratchList(listName);
      if (list) out[index] = Array.from(list.value || []);
    });
    return out;
  };

  const loadWatCompiler = async () => {
    if (watCompiler && watCompilerLoadedUrl === watCompilerUrl) return watCompiler;
    const url = watCompilerUrl;
    try {
      // Default URL: verify the exact file, then run those verified bytes.
      // Custom URL: runs JavaScript from the address the project gives.
      const mod =
        url === DEFAULT_WAT_URL
          ? await importVerifiedScript(url, DEFAULT_WAT_SHA256)
          : await import(url);
      const init = mod && (mod.default || mod);
      const loaded = typeof init === "function" ? await init() : init;
      const wabt =
        loaded && typeof loaded.then === "function" ? await loaded : loaded;
      if (!wabt || typeof wabt.parseWat !== "function") {
        throw new Error("module is not a WAT compiler");
      }
      watCompiler = wabt;
      watCompilerLoadedUrl = url;
      return wabt;
    } catch (err) {
      watCompiler = null;
      watCompilerLoadedUrl = "";
      throw new Error(`could not load WAT compiler (${errText(err)})`);
    }
  };

  const compileWatSource = async (source) => {
    const wabt = await loadWatCompiler();
    const parsed = wabt.parseWat("asmblocks.wat", source, {
      mutable_globals: true,
      sat_float_to_int: true,
      sign_extension: true,
      bulk_memory: true,
      reference_types: true,
      multi_value: true,
      simd: true,
      threads: true,
      tail_call: true,
    });
    try {
      parsed.resolveNames();
      parsed.validate();
      const binary = parsed.toBinary({ log: false, write_debug_names: true });
      return new Uint8Array(binary.buffer);
    } finally {
      try {
        if (parsed.destroy) parsed.destroy();
      } catch {
        // Ignore cleanup errors.
      }
    }
  };

  const decodeBase64Bytes = (text) => {
    const raw = atob(text);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };

  const isWasmMagic = (bytes) =>
    bytes.length >= 8 &&
    bytes[0] === 0 &&
    bytes[1] === 97 &&
    bytes[2] === 115 &&
    bytes[3] === 109;

  const tryBinarySource = (source) => {
    const text = source.trim();
    if (!text) return null;
    if (text.toLowerCase().startsWith("base64:")) {
      const bytes = decodeBase64Bytes(text.slice(7).replace(/\s+/g, ""));
      return isWasmMagic(bytes) ? bytes : null;
    }
    if (text.startsWith("[") || /^[0-9\s,]+$/.test(text)) {
      try {
        const arr = text.startsWith("[")
          ? JSON.parse(text)
          : text
              .split(/[\s,]+/)
              .filter(Boolean)
              .map(Number);
        if (
          Array.isArray(arr) &&
          arr.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
        ) {
          const bytes = Uint8Array.from(arr);
          if (isWasmMagic(bytes)) return bytes;
        }
      } catch {
        // Not a byte array.
      }
    }
    if (/^[A-Za-z0-9+/=\s]+$/.test(text) && text.replace(/\s/g, "").length > 16) {
      try {
        const bytes = decodeBase64Bytes(text.replace(/\s/g, ""));
        if (isWasmMagic(bytes)) return bytes;
      } catch {
        // Not base64.
      }
    }
    return null;
  };

  const compileWasmSource = async (source) => {
    const binary = tryBinarySource(source);
    const bytes = binary || (await compileWatSource(source));
    return await WebAssembly.compile(bytes);
  };

  const makeHostImports = (record) => {
    const state = () => record.current || {};
    const inVars = () => state().inVars || [];
    const outVars = () => state().outVars || [];
    const inLists = () => state().inLists || [];
    const outLists = () => state().outLists || [];
    const setOut = (index, value) => {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0) return;
      const list = outVars();
      if (i >= list.length) return;
      list[i] = value;
      const flags = state().outSet;
      if (flags) flags[i] = true;
    };
    const readText = (ptr, len) => {
      try {
        const memory = state().memory || record.memory || record.hostMemory;
        if (!memory) return "";
        const p = Number(ptr) >>> 0;
        const n = Number(len) >>> 0;
        return textDecoder.decode(new Uint8Array(memory.buffer, p, n));
      } catch {
        return "";
      }
    };
    const encodeText = (value) => textEncoder.encode(String(value ?? ""));
    const varBytes = (index) => {
      const i = Number(index);
      const current = state();
      const cache = current.varBytes;
      if (cache && cache[i] !== undefined) return cache[i];
      const bytes = encodeText(inVars()[i]);
      if (cache) cache[i] = bytes;
      return bytes;
    };
    const listItemBytes = (listIndex, itemIndex) => {
      const li = Number(listIndex);
      const ii = Number(itemIndex);
      const current = state();
      const cache = current.listBytes;
      const key = li + ":" + ii;
      if (cache) {
        const hit = cache.get(key);
        if (hit !== undefined) return hit;
      }
      const list = inLists()[li];
      const bytes = Array.isArray(list) ? encodeText(list[ii]) : EMPTY_BYTES;
      if (cache) cache.set(key, bytes);
      return bytes;
    };
    const getVar = (index) => toF64(inVars()[Number(index)]);
    const getListItem = (listIndex, itemIndex) => {
      const list = inLists()[Number(listIndex)];
      if (!Array.isArray(list)) return 0;
      return toF64(list[Number(itemIndex)]);
    };
    const clearList = (index) => {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0) return;
      const list = outLists();
      if (i < list.length) list[i] = [];
    };
    const pushList = (index, value) => {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0) return;
      const list = outLists();
      if (i < list.length && Array.isArray(list[i])) list[i].push(toF64(value));
    };
    const pushListText = (index, ptr, len) => {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0) return;
      const list = outLists();
      if (i < list.length && Array.isArray(list[i])) list[i].push(readText(ptr, len));
    };
    const logText = (ptr, len) => {
      const logs = state().logs;
      if (Array.isArray(logs)) logs.push(readText(ptr, len));
    };

    const api = {
      memory: record.hostMemory,
      var_in: getVar,
      in_var: getVar,
      get_var: getVar,
      var_in_text_len: (index) => varBytes(index).length,
      in_var_text_len: (index) => varBytes(index).length,
      var_in_text_byte: (index, offset) => varBytes(index)[Number(offset)] || 0,
      in_var_text_byte: (index, offset) => varBytes(index)[Number(offset)] || 0,
      var_out: setOut,
      out_var: setOut,
      set_var: setOut,
      var_out_text: (index, ptr, len) => setOut(index, readText(ptr, len)),
      out_var_text: (index, ptr, len) => setOut(index, readText(ptr, len)),
      set_var_text: (index, ptr, len) => setOut(index, readText(ptr, len)),
      list_in_len: (index) => {
        const list = inLists()[Number(index)];
        return Array.isArray(list) ? list.length : 0;
      },
      in_list_len: (index) => {
        const list = inLists()[Number(index)];
        return Array.isArray(list) ? list.length : 0;
      },
      get_list_len: (index) => {
        const list = inLists()[Number(index)];
        return Array.isArray(list) ? list.length : 0;
      },
      list_in_get: getListItem,
      in_list_get: getListItem,
      get_list_item: getListItem,
      list_in_text_len: (listIndex, itemIndex) =>
        listItemBytes(listIndex, itemIndex).length,
      in_list_text_len: (listIndex, itemIndex) =>
        listItemBytes(listIndex, itemIndex).length,
      list_in_text_byte: (listIndex, itemIndex, offset) =>
        listItemBytes(listIndex, itemIndex)[Number(offset)] || 0,
      in_list_text_byte: (listIndex, itemIndex, offset) =>
        listItemBytes(listIndex, itemIndex)[Number(offset)] || 0,
      list_out_clear: clearList,
      out_list_clear: clearList,
      clear_list: clearList,
      list_out_push: pushList,
      out_list_push: pushList,
      push_list: pushList,
      list_out_push_text: pushListText,
      out_list_push_text: pushListText,
      push_list_text: pushListText,
      log: logText,
      host_log: logText,
    };

    return {
      env: api,
      asm: api,
      asmblocks: api,
    };
  };

  const compileRecord = async (record) => {
    const module = await compileWasmSource(record.source);
    const hostMemory = new WebAssembly.Memory({ initial: 256 });
    record.hostMemory = hostMemory;
    record.current = null;
    const imports = makeHostImports(record);
    const instance = await WebAssembly.instantiate(module, imports);
    record.module = module;
    record.instance = instance;
    record.memory =
      instance.exports && instance.exports.memory instanceof WebAssembly.Memory
        ? instance.exports.memory
        : hostMemory;
    record.ready = true;
    record.error = "";
  };

  const findWasmExport = (record) => {
    const exports = (record.instance && record.instance.exports) || {};
    if (typeof exports[record.name] === "function") return exports[record.name];
    if (typeof exports.main === "function") return exports.main;
    if (typeof exports.run === "function") return exports.run;
    if (typeof exports.call === "function") return exports.call;
    for (const key in exports) {
      if (typeof exports[key] === "function") return exports[key];
    }
    return null;
  };

  const runDefinedWasm = (name, valuesArg, listsArg) => {
    const record = WASM_FUNCS.get(name);
    if (!record) throw new Error(`no wasm function named "${name}"`);
    if (!record.instance) {
      throw new Error(record.error || "wasm function is not compiled");
    }
    const values = parseValueList(valuesArg);
    const inVars = new Array(record.inVars.length);
    for (let i = 0; i < inVars.length; i++) {
      inVars[i] = values[i] !== undefined ? values[i] : "";
    }
    const inLists = parseInputLists(listsArg, record);
    const outVars = new Array(record.outVars.length).fill("");
    const outLists = new Array(record.outLists.length).fill(null);
    for (let i = 0; i < outLists.length; i++) outLists[i] = [];
    const outSet = new Array(record.outVars.length).fill(false);
    const current = {
      inVars,
      inLists,
      outVars,
      outLists,
      outSet,
      varBytes: [],
      listBytes: new Map(),
      logs: [],
      returnValue: "",
      memory: record.memory,
    };
    record.current = current;
    try {
      const fn = findWasmExport(record);
      if (!fn) {
        throw new Error(
          "no exported function found (export main, run or the function name)",
        );
      }
      const args = inVars.map(toF64);
      let result;
      try {
        result = fn(...args);
      } catch (err) {
        if (/BigInt/i.test(errText(err))) {
          result = fn(...args.map((value) => BigInt(Math.trunc(toF64(value)))));
        } else {
          throw err;
        }
      }
      if (Array.isArray(result)) {
        current.returnValue = result.map((value) =>
          typeof value === "bigint" ? Number(value) : value,
        );
        current.returnValue.forEach((value, index) => {
          if (index < outVars.length && !current.outSet[index]) {
            outVars[index] = value;
            current.outSet[index] = true;
          }
        });
      } else if (typeof result === "number" || typeof result === "bigint") {
        const value = typeof result === "bigint" ? Number(result) : result;
        current.returnValue = value;
        if (outVars.length > 0 && !current.outSet[0]) {
          outVars[0] = value;
          current.outSet[0] = true;
        }
      } else if (result !== undefined) {
        current.returnValue = result;
      }
      const resultVars = {};
      record.outVars.forEach((varName, index) => {
        resultVars[varName] = outVars[index];
      });
      const resultLists = {};
      record.outLists.forEach((listName, index) => {
        resultLists[listName] = outLists[index];
      });
      wasmLastResults = {
        function: name,
        vars: resultVars,
        lists: resultLists,
        returnValue: current.returnValue,
        logs: current.logs,
      };
      return wasmLastResults;
    } finally {
      record.current = null;
    }
  };
}
