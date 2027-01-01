// Everything here is placed at the top of the built extension, so block
// handlers in src/blocks/ can use these names without imports.
export function setup() {
  const { Cast } = Scratch;

  const DEFAULT_WAT_URL = "https://cdn.jsdelivr.net/npm/wabt@1.0.39/+esm";
  const FALLBACK_WAT_URL = "https://esm.sh/wabt@1.0.39";
  const DEFAULT_LINUX_URL =
    "https://cdn.jsdelivr.net/npm/unkernel@0.3.0-261211-8c60aa6/dist/web.mjs";
  const FALLBACK_LINUX_URL =
    "https://unpkg.com/unkernel@0.3.0-261211-8c60aa6/dist/web.mjs";
  // GitHub release assets send no CORS header, so browsers cannot read them.
  // These mirrors add CORS and keep Range support.
  const LINUX_GITHUB_PROXIES = [
    "https://gh-proxy.com/",
    "https://gh-proxy.org/",
  ];
  const LINUX_GITHUB_DISTROS = {
    alpine:
      "https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/alpine.erofs",
    arch: "https://github.com/swarooppatilx/unkernel/releases/download/v0.2.0-261128-5b180b1/arch.erofs",
    core: "https://github.com/jpeckenpaugh/uk-lodolite-studio/releases/download/tinycore-v0.1/tinycore.erofs",
    debian:
      "https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/debian.erofs",
    "debian:docker":
      "https://github.com/iddar/uncontainer/releases/download/image-debian-docker-v2/debian-docker.erofs",
  };
  const LINUX_UNOCI_DISTROS = {
    alpine: "https://unoci.dev/v0/docker.io/library/alpine:latest",
    debian: "https://unoci.dev/v0/docker.io/library/debian:latest",
  };
  const DEFAULT_LINUX_DISTROS = {
    alpine: LINUX_GITHUB_PROXIES[0] + LINUX_GITHUB_DISTROS.alpine,
    arch: LINUX_GITHUB_PROXIES[0] + LINUX_GITHUB_DISTROS.arch,
    core: LINUX_GITHUB_PROXIES[0] + LINUX_GITHUB_DISTROS.core,
    debian: LINUX_GITHUB_PROXIES[0] + LINUX_GITHUB_DISTROS.debian,
    "debian:docker":
      LINUX_GITHUB_PROXIES[0] + LINUX_GITHUB_DISTROS["debian:docker"],
    ubuntu: "https://unoci.dev/v0/docker.io/library/ubuntu:26.04",
  };

  const BTN_LEFT = 272;
  const BTN_RIGHT = 273;
  const BTN_MIDDLE = 274;

  const TERMINAL_LIMIT = 1000000;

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

  let linuxSdkUrl = DEFAULT_LINUX_URL;
  let linuxSdk = null;
  let linuxVm = null;
  let linuxShell = null;
  let linuxBooted = false;
  let linuxShellRunning = false;
  let linuxTerminal = "";
  let linuxLastError = "";
  let linuxLastStderr = "";
  let linuxLastExitCode = null;
  let linuxLastStdout = "";
  let linuxDisplayWidth = 640;
  let linuxDisplayHeight = 480;
  let linuxPointerX = 0;
  let linuxPointerY = 0;
  let linuxCanvas = null;
  let linuxDiskName = "kwdata";
  let linuxDiskVersion = "v1";
  let linuxActiveDiskBackend = "none";
  let linuxActiveDiskName = "";
  let linuxActiveDiskVersion = "v1";
  let linuxUseWorker = false;
  let linuxDistro = "";
  let linuxRunningDistroName = "";
  let linuxMemoryMiB = 512;
  let linuxConsoleCols = 80;
  let linuxConsoleRows = 24;
  let linuxStorageNotice = "";
  let linuxLastSnapshot = "";
  let linuxSoundEnabled = false;
  let linuxMicEnabled = false;
  let linuxCameraEnabled = false;
  let linuxAttachedSound = false;
  let linuxAttachedMic = false;
  let linuxAttachedCamera = false;
  let linuxSoundState = "idle";
  let linuxMicState = "idle";
  let linuxCameraState = "idle";
  let linuxAudioOut = null;
  let linuxAudioIn = null;
  let linuxCamera = null;
  let linuxDistroUrls = { ...DEFAULT_LINUX_DISTROS };
  let linuxBootDistroUrl = "";

  const errText = (err) => String(err && err.message ? err.message : err);

  const parseLinuxOnOff = (value, fallback) => {
    const text = Cast.toString(value).trim().toLowerCase();
    if (!text) return fallback;
    if (["on", "true", "1", "yes", "enable", "enabled"].includes(text)) {
      return true;
    }
    if (["off", "false", "0", "no", "disable", "disabled"].includes(text)) {
      return false;
    }
    throw new Error(`expected on or off, got "${value}"`);
  };

  const clampInt = (value, min, max, fallback) => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  const toF64 = (value) => {
    const n = typeof value === "bigint" ? Number(value) : Number(value);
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
    const targets = Array.from(runtime.targets || []);
    if (runtime.getEditingTarget) {
      const edit = runtime.getEditingTarget();
      if (edit && !targets.includes(edit)) targets.unshift(edit);
    }
    for (const target of targets) {
      try {
        if (target && typeof target.lookupVariableByNameAndType === "function") {
          const found = target.lookupVariableByNameAndType(wanted, "list");
          if (found) return found;
        }
      } catch {
        // Keep looking in the raw variable map below.
      }
      const vars = (target && target.variables) || {};
      for (const id of Object.keys(vars)) {
        const variable = vars[id];
        if (variable && variable.type === "list" && variable.name === wanted) {
          return variable;
        }
      }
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
    const urls = [watCompilerUrl];
    if (watCompilerUrl === DEFAULT_WAT_URL) urls.push(FALLBACK_WAT_URL);
    let lastErr = null;
    for (const url of urls) {
      try {
        const mod = await import(url);
        const init = mod && (mod.default || mod);
        const loaded = typeof init === "function" ? await init() : init;
        const wabt =
          loaded && typeof loaded.then === "function" ? await loaded : loaded;
        if (!wabt || typeof wabt.parseWat !== "function") {
          throw new Error("module is not a WAT compiler");
        }
        watCompiler = wabt;
        watCompilerLoadedUrl = watCompilerUrl;
        return wabt;
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`could not load WAT compiler (${errText(lastErr)})`);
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
        return new TextDecoder().decode(new Uint8Array(memory.buffer, p, n));
      } catch {
        return "";
      }
    };
    const encodeText = (value) => new TextEncoder().encode(String(value ?? ""));
    const varBytes = (index) => encodeText(inVars()[Number(index)]);
    const listItemBytes = (listIndex, itemIndex) => {
      const list = inLists()[Number(listIndex)];
      if (!Array.isArray(list)) return new Uint8Array(0);
      return encodeText(list[Number(itemIndex)]);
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
    const candidates = [record.name, "main", "run", "call"];
    for (const name of candidates) {
      if (typeof exports[name] === "function") return exports[name];
    }
    for (const key of Object.keys(exports)) {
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
    const inVars = record.inVars.map((_, index) =>
      values[index] !== undefined ? values[index] : "",
    );
    const inLists = parseInputLists(listsArg, record);
    const outVars = record.outVars.map(() => "");
    const outLists = record.outLists.map(() => []);
    const current = {
      inVars,
      inLists,
      outVars,
      outLists,
      outSet: record.outVars.map(() => false),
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

  const loadLinuxSdk = async () => {
    if (linuxSdk) return linuxSdk;
    const urls = [linuxSdkUrl];
    if (linuxSdkUrl === DEFAULT_LINUX_URL) urls.push(FALLBACK_LINUX_URL);
    let lastErr = null;
    for (const url of urls) {
      try {
        const mod = await import(url);
        const sdk = mod && mod.createKernel ? mod : mod && mod.default;
        if (!sdk || typeof sdk.createKernel !== "function") {
          throw new Error("module has no createKernel export");
        }
        linuxSdk = sdk;
        return sdk;
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`could not load unkernel SDK (${errText(lastErr)})`);
  };

  const safeLinuxDiskName = (value) => {
    let text = Cast.toString(value).trim();
    if (!text) text = "kwdata";
    text = text.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+$/, "");
    if (!text || text === "." || text === "..") text = "kwdata";
    return text.slice(0, 80);
  };

  const safeLinuxSnapshotName = (value) => {
    let text = Cast.toString(value).trim();
    if (!text) text = "main";
    text = text.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+$/, "");
    if (!text || text === "." || text === "..") text = "main";
    return text.slice(0, 80);
  };

  const LINUX_WM_NET_WAIT =
    "for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do grep -q nameserver /etc/resolv.conf 2>/dev/null && break; sleep 1; done";
  const linuxWmStartCommand = (install, wm) =>
    `${LINUX_WM_NET_WAIT}; if command -v sudo >/dev/null 2>&1; then S=sudo; else S=; fi; ` +
    `(command -v Xorg >/dev/null 2>&1 && command -v ${wm} >/dev/null 2>&1 || (${install})) && ` +
    `($S Xorg :0 -ac -nolisten tcp >/tmp/kw-xorg.log 2>&1 &) && sleep 2 && ` +
    `(DISPLAY=:0 ${wm} >/tmp/kw-wm.log 2>&1 &)`;
  const LINUX_WM_START_COMMANDS = {
    alpine: linuxWmStartCommand(
      "$S /etc/kw-apk-enable && $S apk add --no-cache xorg-server xf86-video-fbdev xf86-input-evdev fluxbox",
      "fluxbox",
    ),
    arch: linuxWmStartCommand(
      "$S pacman -Sy --noconfirm --needed xorg-server xf86-video-fbdev xf86-input-evdev fluxbox",
      "fluxbox",
    ),
    core: linuxWmStartCommand("tce-load -wi Xorg flwm", "flwm"),
    debian: linuxWmStartCommand(
      "$S apt-get update -qq && $S apt-get install -y -qq --no-install-recommends xserver-xorg-core xserver-xorg-input-evdev xserver-xorg-video-fbdev fluxbox",
      "fluxbox",
    ),
    ubuntu: linuxWmStartCommand(
      "$S apt-get update -qq && $S apt-get install -y -qq --no-install-recommends xserver-xorg-core xserver-xorg-input-evdev xserver-xorg-video-fbdev fluxbox",
      "fluxbox",
    ),
  };
  const linuxWmDistroKey = (name) => {
    const text = String(name || "").trim().toLowerCase();
    if (!text) return "";
    if (text === "core" || text.includes("tinycore") || text.includes("picore")) {
      return "core";
    }
    if (text.startsWith("debian")) return "debian";
    if (text.startsWith("ubuntu")) return "ubuntu";
    if (text.startsWith("alpine")) return "alpine";
    if (text.startsWith("arch")) return "arch";
    return "";
  };
  const getLinuxWmStartCommand = async () => {
    const vm = ensureLinuxVm();
    let name = linuxRunningDistroName;
    if (!name) {
      const res = await vm.exec("sh", [
        "-c",
        "cat /usr/lib/kw-distro 2>/dev/null || (sed -n 's/^ID=//p' /etc/os-release 2>/dev/null | tr -d '\"' | head -n 1)",
      ]);
      const stdout =
        typeof res.stdout === "string" ? res.stdout : decodeTerminalBytes(res.stdout);
      name = stdout.trim().toLowerCase();
      if (name) linuxRunningDistroName = name;
    }
    const key = linuxWmDistroKey(name);
    const command = key ? LINUX_WM_START_COMMANDS[key] : "";
    if (!command) {
      throw new Error(
        `no window manager start command for linux distro "${name || "unknown"}"`,
      );
    }
    return command;
  };

  const linuxDistroNames = () => Object.keys(linuxDistroUrls).sort();

  const resolveLinuxDistro = (value) => {
    const text = Cast.toString(value).trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text) || text.startsWith("/")) {
      return text;
    }
    const url = linuxDistroUrls[text.toLowerCase()];
    if (!url) {
      throw new Error(
        `unknown linux distro "${text}" (known: ${linuxDistroNames().join(", ")})`,
      );
    }
    return url;
  };

  const linuxDistroCandidates = (name, url) => {
    const out = [];
    const add = (item) => {
      if (item && !out.includes(item)) out.push(item);
    };
    if (!url) return out;
    if (/^https?:\/\/(github\.com|release-assets\.githubusercontent\.com)\//i.test(url)) {
      for (const base of LINUX_GITHUB_PROXIES) add(base + url);
    }
    add(url);
    add(LINUX_UNOCI_DISTROS[name]);
    return out;
  };

  const resolveLinuxDistroCandidates = (value) => {
    const text = Cast.toString(value).trim();
    if (!text) return [""];
    if (/^https?:\/\//i.test(text) || text.startsWith("/")) {
      return linuxDistroCandidates("", text);
    }
    const key = text.toLowerCase();
    const url = linuxDistroUrls[key];
    if (!url) {
      throw new Error(
        `unknown linux distro "${text}" (known: ${linuxDistroNames().join(", ")})`,
      );
    }
    return linuxDistroCandidates(key, url);
  };

  const createLinuxKernel = async (sdk, options, distroValue) => {
    const candidates = resolveLinuxDistroCandidates(distroValue);
    let lastErr = null;
    for (const url of candidates) {
      const attempt = { ...options };
      if (url) attempt.distro = url;
      else delete attempt.distro;
      try {
        const vm = await sdk.createKernel(attempt);
        options.distro = url || "";
        return vm;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("could not boot linux");
  };

  const isLinuxImageUrl = (url) => {
    if (/\.(erofs|img|raw|iso)(?:[?#]|$)/i.test(url)) return true;
    if (/^https?:\/\/unoci\.dev\//i.test(url)) return true;
    if (/^https?:\/\/(gh-proxy\.(com|org)\/)?github\.com\/.+\/releases\/download\//i.test(url)) {
      return true;
    }
    return Object.values(linuxDistroUrls).includes(url);
  };

  const setLinuxUrlValue = (value) => {
    const url = Cast.toString(value).trim() || DEFAULT_LINUX_URL;
    if (isLinuxImageUrl(url)) {
      // Distro image URLs are not ES modules. Keep the SDK URL and use
      // this image when boot has no distro name.
      linuxBootDistroUrl = url;
      return;
    }
    linuxSdkUrl = url;
    linuxSdk = null;
    linuxBootDistroUrl = "";
  };

  const setLinuxDistroUrl = (nameArg, urlArg) => {
    let name = Cast.toString(nameArg).trim().toLowerCase();
    if (!name) throw new Error("linux distro name is empty");
    name = name.replace(/[^a-z0-9_.:-]+/g, "_");
    const url = Cast.toString(urlArg).trim();
    if (!url) {
      delete linuxDistroUrls[name];
      return name;
    }
    if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) {
      throw new Error(`linux distro url must be http(s) or absolute: "${url}"`);
    }
    linuxDistroUrls[name] = url;
    return name;
  };

  const ensureLinuxAudioOut = async () => {
    if (linuxAudioOut && linuxAudioOut.state !== "closed") return linuxAudioOut;
    const sdk = await loadLinuxSdk();
    if (typeof sdk.createAudioOut !== "function") {
      throw new Error("unkernel SDK has no createAudioOut export");
    }
    linuxAudioOut = sdk.createAudioOut({
      onChange: (state) => {
        linuxSoundState = state;
      },
    });
    linuxSoundState = linuxAudioOut.state || "idle";
    return linuxAudioOut;
  };

  const closeLinuxAudioOut = async () => {
    const audio = linuxAudioOut;
    linuxAudioOut = null;
    linuxSoundState = "idle";
    if (audio && typeof audio.close === "function") {
      try {
        await audio.close();
      } catch {
        // Ignore close errors.
      }
    }
  };

  const ensureLinuxAudioIn = async () => {
    if (linuxAudioIn && linuxAudioIn.state !== "closed") return linuxAudioIn;
    const sdk = await loadLinuxSdk();
    if (typeof sdk.createAudioIn !== "function") {
      throw new Error("unkernel SDK has no createAudioIn export");
    }
    linuxAudioIn = sdk.createAudioIn({
      onChange: (state) => {
        linuxMicState = state;
      },
    });
    linuxMicState = linuxAudioIn.state || "idle";
    return linuxAudioIn;
  };

  const closeLinuxAudioIn = async () => {
    const audio = linuxAudioIn;
    linuxAudioIn = null;
    linuxMicState = "idle";
    if (audio && typeof audio.close === "function") {
      try {
        await audio.close();
      } catch {
        // Ignore close errors.
      }
    }
  };

  const ensureLinuxCamera = async () => {
    if (linuxCamera && linuxCamera.state !== "closed") return linuxCamera;
    const sdk = await loadLinuxSdk();
    if (typeof sdk.createCamera !== "function") {
      throw new Error("unkernel SDK has no createCamera export");
    }
    linuxCamera = sdk.createCamera({
      onChange: (state) => {
        linuxCameraState = state;
      },
    });
    linuxCameraState = linuxCamera.state || "idle";
    return linuxCamera;
  };

  const closeLinuxCamera = async () => {
    const camera = linuxCamera;
    linuxCamera = null;
    linuxCameraState = "idle";
    if (camera && typeof camera.close === "function") {
      try {
        await camera.close();
      } catch {
        // Ignore close errors.
      }
    }
  };

  const applyLinuxSound = async (enabled) => {
    linuxSoundEnabled = Boolean(enabled);
    if (linuxSoundEnabled) {
      await ensureLinuxAudioOut();
    } else {
      await closeLinuxAudioOut();
    }
  };

  const applyLinuxMic = async (enabled) => {
    linuxMicEnabled = Boolean(enabled);
    if (linuxMicEnabled) {
      await ensureLinuxAudioIn();
    } else {
      await closeLinuxAudioIn();
    }
  };

  const applyLinuxCamera = async (enabled) => {
    linuxCameraEnabled = Boolean(enabled);
    if (linuxCameraEnabled) {
      await ensureLinuxCamera();
    } else {
      await closeLinuxCamera();
    }
  };

  const safeMediaStats = (source) => {
    try {
      return source && typeof source.stats === "function" ? source.stats() : null;
    } catch {
      return null;
    }
  };

  const getLinuxMediaStatus = () => ({
    sound: {
      enabled: linuxSoundEnabled,
      attached: linuxAttachedSound,
      state: linuxAudioOut ? linuxAudioOut.state : linuxSoundEnabled ? "idle" : "off",
      playing: Boolean(linuxAudioOut && linuxAudioOut.playing),
      muted: Boolean(linuxAudioOut && linuxAudioOut.muted),
      stats: safeMediaStats(linuxAudioOut),
    },
    mic: {
      enabled: linuxMicEnabled,
      attached: linuxAttachedMic,
      state: linuxAudioIn ? linuxAudioIn.state : linuxMicEnabled ? "idle" : "off",
      stats: safeMediaStats(linuxAudioIn),
    },
    camera: {
      enabled: linuxCameraEnabled,
      attached: linuxAttachedCamera,
      state: linuxCamera ? linuxCamera.state : linuxCameraEnabled ? "idle" : "off",
      stats: safeMediaStats(linuxCamera),
    },
  });

  const getOpfsRootDir = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.storage ||
      typeof navigator.storage.getDirectory !== "function"
    ) {
      throw new Error("OPFS is not available in this browser");
    }
    try {
      return await navigator.storage.getDirectory();
    } catch (err) {
      throw new Error(`browser refused OPFS (${errText(err)})`);
    }
  };

  const getLinuxSnapshotDir = async (create) => {
    const root = await getOpfsRootDir();
    let base;
    try {
      base = await root.getDirectoryHandle("asmblocks-linux", { create: Boolean(create) });
    } catch (err) {
      if (!create && err && err.name === "NotFoundError") return null;
      throw err;
    }
    try {
      return await base.getDirectoryHandle("snapshots", { create: Boolean(create) });
    } catch (err) {
      if (!create && err && err.name === "NotFoundError") return null;
      throw err;
    }
  };

  const writeOpfsFile = async (dir, name, data) => {
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
    } catch (err) {
      try {
        if (typeof writable.abort === "function") await writable.abort();
      } catch {
        // Ignore abort errors.
      }
      throw err;
    }
  };

  const readOpfsFileBytes = async (dir, name) => {
    const handle = await dir.getFileHandle(name);
    const file = await handle.getFile();
    return new Uint8Array(await file.arrayBuffer());
  };

  const removeOpfsFile = async (dir, name) => {
    try {
      await dir.removeEntry(name);
    } catch (err) {
      if (!err || err.name !== "NotFoundError") throw err;
    }
  };

  const readLinuxSnapshotMeta = async (dir, name) => {
    try {
      const bytes = await readOpfsFileBytes(dir, `${name}.json`);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (err) {
      if (err && (err.name === "NotFoundError" || err.name === "SyntaxError")) return null;
      throw err;
    }
  };

  const listLinuxOpfsDisks = async () => {
    const root = await getOpfsRootDir();
    let diskRoot = null;
    try {
      diskRoot = await root.getDirectoryHandle("kwdisk");
    } catch (err) {
      if (err && err.name === "NotFoundError") return [];
      throw err;
    }
    const ids = [];
    for await (const key of diskRoot.keys()) ids.push(key);
    ids.sort();
    let sdk = linuxSdk;
    if (!sdk) {
      try {
        sdk = await loadLinuxSdk();
      } catch {
        sdk = null;
      }
    }
    const out = [];
    const defaultVersion = linuxDiskVersion || "v1";
    for (const id of ids) {
      let name = id;
      let version = defaultVersion;
      const suffix = `-${version}`;
      if (id.endsWith(suffix)) {
        name = id.slice(0, -suffix.length);
      } else {
        const match = id.match(/^(.*)-v(\d+)$/);
        if (match) {
          name = match[1];
          version = `v${match[2]}`;
        }
      }
      let info = null;
      if (sdk && typeof sdk.dataDiskInfo === "function") {
        try {
          info = await sdk.dataDiskInfo({ name, version, backend: "opfs", bytes: true });
        } catch (err) {
          info = { error: errText(err) };
        }
      }
      out.push({
        ...(info || {}),
        name,
        version,
        id,
        active: name === linuxDiskName,
      });
    }
    return out;
  };

  const getLinuxOpfsDiskInfo = async (nameArg) => {
    const sdk = await loadLinuxSdk();
    if (typeof sdk.dataDiskInfo !== "function") {
      throw new Error("unkernel SDK has no dataDiskInfo export");
    }
    const name = safeLinuxDiskName(nameArg === undefined ? linuxDiskName : nameArg);
    const version = linuxDiskVersion || "v1";
    const info = await sdk.dataDiskInfo({ name, version, backend: "opfs", bytes: true });
    return { ...info, name, version, active: name === linuxDiskName };
  };

  const deleteLinuxOpfsDisk = async (nameArg) => {
    const sdk = await loadLinuxSdk();
    if (typeof sdk.resetDataDisk !== "function") {
      throw new Error("unkernel SDK has no resetDataDisk export");
    }
    const name = safeLinuxDiskName(nameArg === undefined ? linuxDiskName : nameArg);
    if (linuxVm && name === linuxDiskName) {
      throw new Error(`stop the linux vm before deleting disk "${name}"`);
    }
    await sdk.resetDataDisk({ name, version: linuxDiskVersion || "v1", backend: "opfs" });
  };

  const listLinuxSnapshots = async () => {
    const dir = await getLinuxSnapshotDir(false);
    if (!dir) return [];
    const out = [];
    for await (const key of dir.keys()) {
      if (!key.endsWith(".json")) continue;
      const base = key.slice(0, -5);
      try {
        const meta = await readLinuxSnapshotMeta(dir, base);
        if (!meta) continue;
        let bytes = 0;
        try {
          bytes = (await (await dir.getFileHandle(`${base}.snap`)).getFile()).size;
        } catch {
          continue;
        }
        out.push({ ...meta, name: base, bytes });
      } catch {
        // Skip broken metadata.
      }
    }
    out.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
    return out;
  };

  const hasLinuxSnapshot = async (nameArg) => {
    const dir = await getLinuxSnapshotDir(false);
    if (!dir) return false;
    const name = safeLinuxSnapshotName(nameArg);
    try {
      const meta = await readLinuxSnapshotMeta(dir, name);
      if (!meta) return false;
      const file = await (await dir.getFileHandle(`${name}.snap`)).getFile();
      return file.size > 0;
    } catch {
      return false;
    }
  };

  const getLinuxSnapshotInfo = async (nameArg) => {
    const dir = await getLinuxSnapshotDir(false);
    const name = safeLinuxSnapshotName(nameArg);
    if (!dir) throw new Error(`linux snapshot "${name}" not found`);
    const meta = await readLinuxSnapshotMeta(dir, name);
    if (!meta) throw new Error(`linux snapshot "${name}" not found`);
    let bytes = 0;
    try {
      bytes = (await (await dir.getFileHandle(`${name}.snap`)).getFile()).size;
    } catch {
      throw new Error(`linux snapshot "${name}" has no data file`);
    }
    return { ...meta, name, bytes };
  };

  const deleteLinuxSnapshot = async (nameArg) => {
    const dir = await getLinuxSnapshotDir(false);
    if (!dir) return;
    const name = safeLinuxSnapshotName(nameArg);
    await removeOpfsFile(dir, `${name}.snap`);
    await removeOpfsFile(dir, `${name}.json`);
    if (linuxLastSnapshot === name) linuxLastSnapshot = "";
  };

  const getLinuxOpfsStatus = async () => {
    let sdk = linuxSdk;
    if (!sdk) {
      try {
        sdk = await loadLinuxSdk();
      } catch {
        sdk = null;
      }
    }
    let available = false;
    let blocker = "";
    if (sdk && typeof sdk.opfsBlocker === "function") {
      blocker = sdk.opfsBlocker() || "";
      if (!blocker && typeof sdk.opfsAvailable === "function") {
        try {
          available = await sdk.opfsAvailable();
        } catch {
          available = false;
        }
      }
    } else {
      blocker = "unkernel SDK has no OPFS support";
    }
    if (!available && !blocker) blocker = "OPFS is not available";
    let diskInfo = null;
    if (available) {
      try {
        diskInfo = await getLinuxOpfsDiskInfo(linuxDiskName);
      } catch (err) {
        diskInfo = { name: linuxDiskName, error: errText(err) };
      }
    }
    let snapshots = 0;
    try {
      snapshots = (await listLinuxSnapshots()).length;
    } catch {
      // Ignore snapshot list errors.
    }
    return {
      available,
      blocker,
      selectedDisk: linuxDiskName,
      activeDisk: linuxActiveDiskBackend === "opfs" ? linuxActiveDiskName : "",
      diskBackend: linuxActiveDiskBackend,
      worker: linuxUseWorker,
      running: Boolean(linuxVm && linuxBooted),
      notice: linuxStorageNotice,
      snapshots,
      lastSnapshot: linuxLastSnapshot,
      diskInfo,
    };
  };

  const appendLinuxTerminal = (text) => {
    if (!text) return;
    linuxTerminal += text;
    if (linuxTerminal.length > TERMINAL_LIMIT) {
      linuxTerminal = linuxTerminal.slice(-TERMINAL_LIMIT);
    }
  };

  const noteLinuxError = (err) => {
    const line = `[asmblocks] ${errText(err)}`;
    appendLinuxTerminal(`\r\n${line}\r\n`);
    return line;
  };

  const decodeTerminalBytes = (bytes) => {
    try {
      if (typeof bytes === "string") return bytes;
      if (!bytes) return "";
      if (typeof TextDecoder === "function") {
        return new TextDecoder().decode(bytes);
      }
      return String.fromCharCode.apply(null, bytes);
    } catch {
      return "";
    }
  };

  const pumpShellOutput = async (pty) => {
    try {
      const reader = pty.output.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) appendLinuxTerminal(decoder.decode(value, { stream: true }));
      }
      const tail = decoder.decode();
      if (tail) appendLinuxTerminal(tail);
    } catch {
      // The session ended or was closed.
    }
  };

  const watchLinuxVmExit = (vm) => {
    if (!vm.exited || typeof vm.exited.then !== "function") return;
    const clear = () => {
      if (linuxVm === vm) {
        linuxVm = null;
        linuxBooted = false;
        linuxShell = null;
        linuxShellRunning = false;
        linuxRunningDistroName = "";
      }
    };
    vm.exited.then(clear).catch(clear);
  };

  const stopLinuxVm = async () => {
    const shell = linuxShell;
    linuxShell = null;
    linuxShellRunning = false;
    if (shell) {
      try {
        if (shell.kill) shell.kill("SIGHUP");
      } catch {
        // Ignore.
      }
      try {
        await shell.close();
      } catch {
        // Ignore.
      }
    }
    const vm = linuxVm;
    linuxVm = null;
    linuxBooted = false;
    linuxRunningDistroName = "";
    if (vm) {
      try {
        await vm.stop({ code: 0, reason: "stopped by AsmBlocks" });
      } catch {
        // Ignore.
      }
    }
    linuxPointerX = 0;
    linuxPointerY = 0;
  };

  const bootLinuxVm = async (memMb, width, height, distro, diskName) => {
    if (linuxVm) await stopLinuxVm();
    const sdk = await loadLinuxSdk();
    linuxDisplayWidth = clampInt(width, 64, 3840, 640);
    linuxDisplayHeight = clampInt(height, 64, 2160, 480);
    linuxTerminal = "";
    linuxLastError = "";
    linuxLastStderr = "";
    linuxLastExitCode = null;
    linuxLastStdout = "";
    linuxPointerX = 0;
    linuxPointerY = 0;
    linuxBooted = false;
    let requestedDisk =
      diskName !== undefined && diskName !== null && Cast.toString(diskName).trim()
        ? safeLinuxDiskName(diskName)
        : safeLinuxDiskName(linuxDiskName);
    const memoryMiB = clampInt(memMb, 64, 4096, 512);
    let useOpfs = false;
    let opfsNotice = "";
    if (typeof sdk.opfsBlocker === "function") {
      opfsNotice = sdk.opfsBlocker() || "";
      if (!opfsNotice && typeof Worker !== "function") {
        opfsNotice = "Web Workers are not available";
      }
      if (!opfsNotice && typeof sdk.opfsAvailable === "function") {
        try {
          if (!(await sdk.opfsAvailable())) opfsNotice = "OPFS is not available";
        } catch (err) {
          opfsNotice = errText(err);
        }
      }
      useOpfs = !opfsNotice;
    } else {
      opfsNotice = "unkernel SDK has no OPFS support";
    }
    const options = {
      memoryMiB,
      display: { width: linuxDisplayWidth, height: linuxDisplayHeight },
      onOutput: (bytes) => appendLinuxTerminal(decodeTerminalBytes(bytes)),
      onDisplay: (mode) => {
        if (mode && mode.width && mode.height) {
          linuxDisplayWidth = mode.width;
          linuxDisplayHeight = mode.height;
        }
      },
    };
    let distroInput = Cast.toString(distro).trim();
    if (!distroInput && linuxBootDistroUrl) distroInput = linuxBootDistroUrl;
    const distroCandidates = resolveLinuxDistroCandidates(distroInput);
    if (!distroCandidates || distroCandidates.length === 0) {
      throw new Error("no linux distro url to boot");
    }
    // debian:docker derives from Debian and keeps the same /data/distros/debian
    // overlay name. Give it its own default disk so switching distros works.
    if (
      requestedDisk === "kwdata" &&
      (/(^|[^a-z0-9])debian[:_-]?docker/i.test(distroInput) ||
        distroCandidates.some((url) => /debian-docker\.erofs/i.test(url)))
    ) {
      requestedDisk = "kwdata-debian-docker";
    }
    if (linuxSoundEnabled) options.sound = await ensureLinuxAudioOut();
    if (linuxMicEnabled) options.soundIn = await ensureLinuxAudioIn();
    if (linuxCameraEnabled) options.camera = await ensureLinuxCamera();
    if (useOpfs) {
      options.worker = true;
      options.disks = [
        {
          kind: "data",
          template: "bundled",
          backend: "opfs",
          name: requestedDisk,
          version: linuxDiskVersion || "v1",
        },
      ];
    }
    let vm;
    try {
      vm = await createLinuxKernel(sdk, options, distroInput);
    } catch (err) {
      if (useOpfs) {
        throw new Error(
          `could not boot linux with OPFS disk "${requestedDisk}": ${errText(err)}`,
        );
      }
      throw err;
    }
    linuxVm = vm;
    linuxBooted = true;
    linuxDiskName = requestedDisk;
    linuxActiveDiskBackend = useOpfs ? "opfs" : "none";
    linuxActiveDiskName = requestedDisk;
    linuxActiveDiskVersion = linuxDiskVersion || "v1";
    linuxUseWorker = useOpfs;
    linuxDistro = options.distro || "";
    linuxRunningDistroName = "";
    linuxAttachedSound = Boolean(options.sound);
    linuxAttachedMic = Boolean(options.soundIn);
    linuxAttachedCamera = Boolean(options.camera);
    linuxMemoryMiB = memoryMiB;
    linuxStorageNotice = opfsNotice;
    watchLinuxVmExit(vm);
    return vm;
  };

  const saveLinuxSnapshot = async (nameArg) => {
    const vm = ensureLinuxVm();
    const sdk = await loadLinuxSdk();
    if (typeof sdk.encodeSnapshot !== "function") {
      throw new Error("unkernel SDK has no encodeSnapshot export");
    }
    if (typeof vm.snapshot !== "function") {
      throw new Error("this linux vm does not support snapshots");
    }
    const name = safeLinuxSnapshotName(nameArg);
    const dir = await getLinuxSnapshotDir(true);
    const snapFile = `${name}.snap`;
    const metaFile = `${name}.json`;
    const metaBase = {
      savedAt: new Date().toISOString(),
      diskBackend: linuxActiveDiskBackend,
      diskName: linuxActiveDiskName,
      diskVersion: linuxActiveDiskVersion,
      distro: linuxDistro,
      sound: linuxAttachedSound,
      soundIn: linuxAttachedMic,
      camera: linuxAttachedCamera,
      memoryMiB: linuxMemoryMiB,
      displayWidth: linuxDisplayWidth,
      displayHeight: linuxDisplayHeight,
      consoleCols: linuxConsoleCols,
      consoleRows: linuxConsoleRows,
      worker: linuxUseWorker,
    };
    await vm.snapshot({
      commitTimeoutMs: 180000,
      commit: async (snap, signal) => {
        const bytes = sdk.encodeSnapshot(snap);
        if (!bytes || typeof bytes.byteLength !== "number") {
          throw new Error("could not encode linux snapshot");
        }
        await writeOpfsFile(dir, snapFile, bytes);
        const meta = {
          ...metaBase,
          name,
          bytes: bytes.byteLength,
          cpus: snap.cpus || 1,
        };
        await writeOpfsFile(
          dir,
          metaFile,
          new TextEncoder().encode(JSON.stringify(meta)),
        );
        if (signal && signal.aborted) {
          await removeOpfsFile(dir, snapFile);
          await removeOpfsFile(dir, metaFile);
          throw new Error("linux snapshot commit aborted");
        }
      },
    });
    const shell = linuxShell;
    linuxShell = null;
    linuxShellRunning = false;
    if (shell) {
      try {
        await shell.close();
      } catch {
        // Ignore.
      }
    }
    if (linuxVm === vm) {
      linuxVm = null;
      linuxBooted = false;
    }
    linuxPointerX = 0;
    linuxPointerY = 0;
    linuxLastSnapshot = name;
    return name;
  };

  const restoreLinuxSnapshot = async (nameArg) => {
    if (linuxVm) await stopLinuxVm();
    const sdk = await loadLinuxSdk();
    if (typeof sdk.decodeSnapshot !== "function") {
      throw new Error("unkernel SDK has no decodeSnapshot export");
    }
    const name = safeLinuxSnapshotName(nameArg);
    const dir = await getLinuxSnapshotDir(false);
    if (!dir) throw new Error(`linux snapshot "${name}" not found`);
    let meta;
    let bytes;
    try {
      meta = await readLinuxSnapshotMeta(dir, name);
      if (!meta) throw new Error("metadata missing");
      bytes = await readOpfsFileBytes(dir, `${name}.snap`);
    } catch (err) {
      throw new Error(`could not read linux snapshot "${name}" (${errText(err)})`);
    }
    let snap;
    try {
      snap = sdk.decodeSnapshot(bytes);
    } catch (err) {
      throw new Error(`could not decode linux snapshot "${name}" (${errText(err)})`);
    }
    linuxTerminal = "";
    linuxLastError = "";
    linuxLastStderr = "";
    linuxLastExitCode = null;
    linuxLastStdout = "";
    linuxPointerX = 0;
    linuxPointerY = 0;
    linuxBooted = false;
    const width = clampInt(meta.displayWidth, 64, 3840, 640);
    const height = clampInt(meta.displayHeight, 64, 2160, 480);
    const memoryMiB = clampInt(meta.memoryMiB, 64, 4096, 512);
    linuxDisplayWidth = width;
    linuxDisplayHeight = height;
    const options = {
      memoryMiB,
      display: { width, height },
      onOutput: (out) => appendLinuxTerminal(decodeTerminalBytes(out)),
      onDisplay: (mode) => {
        if (mode && mode.width && mode.height) {
          linuxDisplayWidth = mode.width;
          linuxDisplayHeight = mode.height;
        }
      },
      restore: snap,
    };
    if (meta.distro) {
      try {
        options.distro = resolveLinuxDistro(meta.distro);
      } catch {
        options.distro = meta.distro;
      }
    }
    if (meta.sound) options.sound = await ensureLinuxAudioOut();
    if (meta.soundIn) options.soundIn = await ensureLinuxAudioIn();
    if (meta.camera) options.camera = await ensureLinuxCamera();
    const diskBackend = meta.diskBackend === "opfs" ? "opfs" : "none";
    if (diskBackend === "opfs") {
      const blocker = typeof sdk.opfsBlocker === "function" ? sdk.opfsBlocker() : "unkernel SDK has no OPFS support";
      if (blocker) throw new Error(`cannot restore on OPFS disk: ${blocker}`);
      if (typeof Worker !== "function") throw new Error("cannot restore on OPFS disk: Web Workers are not available");
      options.worker = true;
      options.disks = [
        {
          kind: "data",
          template: "bundled",
          backend: "opfs",
          name: safeLinuxDiskName(meta.diskName),
          version: meta.diskVersion || "v1",
        },
      ];
    } else if (meta.worker) {
      options.worker = true;
    }
    linuxDistro = options.distro || "";
    linuxRunningDistroName = "";
    linuxSoundEnabled = Boolean(meta.sound);
    linuxMicEnabled = Boolean(meta.soundIn);
    linuxCameraEnabled = Boolean(meta.camera);
    linuxAttachedSound = linuxSoundEnabled;
    linuxAttachedMic = linuxMicEnabled;
    linuxAttachedCamera = linuxCameraEnabled;
    linuxMemoryMiB = memoryMiB;
    const vm = await createLinuxKernel(sdk, options, options.distro || "");
    linuxVm = vm;
    linuxBooted = true;
    linuxDiskName = diskBackend === "opfs" ? safeLinuxDiskName(meta.diskName) : linuxDiskName;
    linuxDiskVersion = meta.diskVersion || "v1";
    linuxActiveDiskBackend = diskBackend;
    linuxActiveDiskName = diskBackend === "opfs" ? linuxDiskName : "";
    linuxActiveDiskVersion = linuxDiskVersion;
    linuxUseWorker = Boolean(options.worker);
    linuxStorageNotice = "";
    linuxLastSnapshot = name;
    watchLinuxVmExit(vm);
    if (
      Array.isArray(snap.ttys) &&
      snap.ttys.length > 0 &&
      typeof vm.attach === "function"
    ) {
      try {
        const shell = await vm.attach(snap.ttys[0], {
          timeout: linuxDistro ? 120000 : 30000,
        });
        linuxShell = shell;
        linuxShellRunning = true;
        pumpShellOutput(shell);
        if (shell.ended && typeof shell.ended.then === "function") {
          const clearShell = () => {
            if (linuxShell === shell) {
              linuxShell = null;
              linuxShellRunning = false;
            }
          };
          shell.ended.then(clearShell).catch(clearShell);
        }
      } catch (err) {
        linuxStorageNotice = `could not attach saved shell: ${errText(err)}`;
      }
    }
    return vm;
  };

  const ensureLinuxVm = () => {
    if (!linuxVm) {
      throw new Error("linux vm is not running; boot it first");
    }
    return linuxVm;
  };

  const startLinuxShellVm = async (cols, rows) => {
    const vm = ensureLinuxVm();
    if (linuxShell) {
      const old = linuxShell;
      linuxShell = null;
      linuxShellRunning = false;
      try {
        await old.close();
      } catch {
        // Ignore.
      }
    }
    const c = clampInt(cols, 20, 300, 80);
    const r = clampInt(rows, 5, 120, 24);
    linuxConsoleCols = c;
    linuxConsoleRows = r;
    const spawnTimeout = linuxDistro ? 120000 : 30000;
    const noTerminalServer = (err) =>
      Boolean(err && err.code === "ETIMEDOUT") ||
      /no terminal server/i.test(errText(err));
    let shell;
    try {
      shell = await vm.spawn(undefined, undefined, {
        cols: c,
        rows: r,
        detachable: true,
        timeout: spawnTimeout,
      });
    } catch (err) {
      if (noTerminalServer(err)) throw err;
      try {
        shell = await vm.spawn(undefined, undefined, {
          cols: c,
          rows: r,
          timeout: spawnTimeout,
        });
      } catch (err2) {
        if (noTerminalServer(err2)) throw err2;
        shell = await vm.spawn();
        try {
          if (shell.resize) shell.resize(c, r);
        } catch {
          // Ignore resize errors.
        }
      }
    }
    linuxShell = shell;
    linuxShellRunning = true;
    pumpShellOutput(shell);
    if (shell.ended && typeof shell.ended.then === "function") {
      const clear = () => {
        if (linuxShell === shell) {
          linuxShell = null;
          linuxShellRunning = false;
        }
      };
      shell.ended.then(clear).catch(clear);
    }
    return shell;
  };

  const execLinuxCommand = async (cmd) => {
    const vm = ensureLinuxVm();
    linuxLastError = "";
    linuxLastStderr = "";
    linuxLastExitCode = null;
    linuxLastStdout = "";
    try {
      const res = await vm.exec("sh", ["-c", cmd]);
      linuxLastStdout = typeof res.stdout === "string" ? res.stdout : decodeTerminalBytes(res.stdout);
      linuxLastStderr = typeof res.stderr === "string" ? res.stderr : decodeTerminalBytes(res.stderr);
      linuxLastExitCode = typeof res.exitCode === "number" ? res.exitCode : 0;
      return {
        stdout: linuxLastStdout,
        stderr: linuxLastStderr,
        exitCode: linuxLastExitCode,
      };
    } catch (err) {
      linuxLastError = errText(err);
      throw err;
    }
  };

  const sendLinuxTerminal = async (text) => {
    const vm = ensureLinuxVm();
    if (linuxShell) {
      await linuxShell.write(text);
    } else {
      vm.write(text);
    }
  };

  const getEvdev = () => {
    const vm = ensureLinuxVm();
    if (!vm.evdev) throw new Error("linux display input is not available");
    return vm.evdev;
  };

  const getDisplaySize = () => {
    const mode = linuxVm && linuxVm.display && linuxVm.display.mode;
    if (mode && mode.width && mode.height) {
      return { width: mode.width, height: mode.height };
    }
    try {
      const frame = linuxVm && linuxVm.frame ? linuxVm.frame() : null;
      if (frame && frame.width && frame.height) {
        return { width: frame.width, height: frame.height };
      }
    } catch {
      // Use the boot size below.
    }
    return { width: linuxDisplayWidth, height: linuxDisplayHeight };
  };

  const moveLinuxPointer = (x, y, relative) => {
    const evdev = getEvdev();
    const px = Math.round(Number(x) || 0);
    const py = Math.round(Number(y) || 0);
    if (relative) {
      const ok = evdev.mouseOpen ? evdev.move(px, py) : false;
      if (ok) {
        linuxPointerX += px;
        linuxPointerY += py;
      }
      return ok;
    }
    if (evdev.tabletOpen) {
      const size = getDisplaySize();
      const nx = size.width > 0 ? (px + 0.5) / size.width : 0;
      const ny = size.height > 0 ? (py + 0.5) / size.height : 0;
      const ok = evdev.moveTo(nx, ny);
      linuxPointerX = px;
      linuxPointerY = py;
      return ok;
    }
    const dx = px - linuxPointerX;
    const dy = py - linuxPointerY;
    const ok = evdev.mouseOpen ? evdev.move(dx, dy) : false;
    linuxPointerX = px;
    linuxPointerY = py;
    return ok;
  };

  const doLinuxMouse = (action, x, y) => {
    const evdev = getEvdev();
    const key = Cast.toString(action).trim().toLowerCase().replace(/\s+/g, "");
    if (key === "moveby") return moveLinuxPointer(x, y, true);
    if (key === "move" || key === "moveto") return moveLinuxPointer(x, y, false);
    if (key === "wheelup") return evdev.wheel(1);
    if (key === "wheeldown") return evdev.wheel(-1);
    const match = key.match(/^(left|middle|right)(click|down|up)$/);
    if (!match) throw new Error(`unknown mouse action "${action}"`);
    const buttons = {
      left: BTN_LEFT,
      middle: BTN_MIDDLE,
      right: BTN_RIGHT,
    };
    const code = buttons[match[1]];
    const kind = match[2];
    if (kind !== "down") moveLinuxPointer(x, y, false);
    if (kind === "click") {
      const down = evdev.button(code, true);
      const up = evdev.button(code, false);
      return down || up;
    }
    return evdev.button(code, kind === "down");
  };

  const KEY_CODE_FALLBACK = {
    Escape: 1,
    Digit1: 2,
    Digit2: 3,
    Digit3: 4,
    Digit4: 5,
    Digit5: 6,
    Digit6: 7,
    Digit7: 8,
    Digit8: 9,
    Digit9: 10,
    Digit0: 11,
    Minus: 12,
    Equal: 13,
    Backspace: 14,
    Tab: 15,
    KeyQ: 16,
    KeyW: 17,
    KeyE: 18,
    KeyR: 19,
    KeyT: 20,
    KeyY: 21,
    KeyU: 22,
    KeyI: 23,
    KeyO: 24,
    KeyP: 25,
    BracketLeft: 26,
    BracketRight: 27,
    Enter: 28,
    ControlLeft: 29,
    KeyA: 30,
    KeyS: 31,
    KeyD: 32,
    KeyF: 33,
    KeyG: 34,
    KeyH: 35,
    KeyJ: 36,
    KeyK: 37,
    KeyL: 38,
    Semicolon: 39,
    Quote: 40,
    Backquote: 41,
    ShiftLeft: 42,
    Backslash: 43,
    KeyZ: 44,
    KeyX: 45,
    KeyC: 46,
    KeyV: 47,
    KeyB: 48,
    KeyN: 49,
    KeyM: 50,
    Comma: 51,
    Period: 52,
    Slash: 53,
    ShiftRight: 54,
    NumpadMultiply: 55,
    AltLeft: 56,
    Space: 57,
    CapsLock: 58,
    F1: 59,
    F2: 60,
    F3: 61,
    F4: 62,
    F5: 63,
    F6: 64,
    F7: 65,
    F8: 66,
    F9: 67,
    F10: 68,
    Numpad7: 71,
    Numpad8: 72,
    Numpad9: 73,
    NumpadSubtract: 74,
    Numpad4: 75,
    Numpad5: 76,
    Numpad6: 77,
    NumpadAdd: 78,
    Numpad1: 79,
    Numpad2: 80,
    Numpad3: 81,
    Numpad0: 82,
    NumpadDecimal: 83,
    IntlBackslash: 86,
    F11: 87,
    F12: 88,
    NumpadEnter: 96,
    ControlRight: 97,
    NumpadDivide: 98,
    AltRight: 100,
    Home: 102,
    ArrowUp: 103,
    PageUp: 104,
    ArrowLeft: 105,
    ArrowRight: 106,
    End: 107,
    ArrowDown: 108,
    PageDown: 109,
    Insert: 110,
    Delete: 111,
    MetaLeft: 125,
    MetaRight: 126,
  };

  const resolveKeyCode = (key) => {
    const raw = Cast.toString(key).trim();
    if (!raw) return 0;
    if (/^\d+$/.test(raw)) return Number(raw);
    if (linuxSdk && typeof linuxSdk.domCodeToLinux === "function") {
      try {
        const code = linuxSdk.domCodeToLinux(raw);
        if (code) return code;
      } catch {
        // Use the fallback table below.
      }
    }
    if (/^[a-zA-Z]$/.test(raw)) {
      const code = KEY_CODE_FALLBACK[`Key${raw.toUpperCase()}`];
      if (code) return code;
    }
    if (/^[0-9]$/.test(raw)) {
      const code = KEY_CODE_FALLBACK[`Digit${raw}`];
      if (code) return code;
    }
    return KEY_CODE_FALLBACK[raw] || 0;
  };

  const doLinuxKey = (action, key) => {
    const evdev = getEvdev();
    const code = resolveKeyCode(key);
    if (!code) throw new Error(`unknown key "${key}"`);
    const kind = Cast.toString(action).trim().toLowerCase();
    if (kind === "down") return evdev.key(code, true);
    if (kind === "up") return evdev.key(code, false);
    if (kind === "tap" || kind === "click") {
      const down = evdev.key(code, true);
      const up = evdev.key(code, false);
      return down || up;
    }
    throw new Error(`unknown key action "${action}"`);
  };

  const getLinuxFrame = () => {
    const vm = ensureLinuxVm();
    if (typeof vm.frame !== "function") return null;
    try {
      return vm.frame();
    } catch (err) {
      linuxLastError = errText(err);
      return null;
    }
  };

  const frameToCanvas = (frame) => {
    if (typeof document === "undefined") {
      throw new Error("canvas is not available");
    }
    if (!linuxCanvas) linuxCanvas = document.createElement("canvas");
    linuxCanvas.width = frame.width;
    linuxCanvas.height = frame.height;
    const ctx = linuxCanvas.getContext("2d");
    if (!ctx) throw new Error("2d canvas context is not available");
    const pixels = new Uint8ClampedArray(frame.data);
    ctx.putImageData(new ImageData(pixels, frame.width, frame.height), 0, 0);
    return linuxCanvas;
  };

  const bytesToBase64 = (bytes) => {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  const frameToPpmBytes = (frame) => {
    const header = new TextEncoder().encode(`P6\n${frame.width} ${frame.height}\n255\n`);
    const out = new Uint8Array(header.length + frame.width * frame.height * 3);
    out.set(header, 0);
    let offset = header.length;
    const data = frame.data;
    for (let i = 0; i < frame.width * frame.height; i++) {
      const p = i * 4;
      out[offset++] = data[p] || 0;
      out[offset++] = data[p + 1] || 0;
      out[offset++] = data[p + 2] || 0;
    }
    return out;
  };

  const getLinuxImage = (type) => {
    const frame = getLinuxFrame();
    if (!frame) return "";
    const kind = Cast.toString(type).trim().toLowerCase();
    if (kind === "json" || kind === "rgba") {
      return JSON.stringify({
        width: frame.width,
        height: frame.height,
        data: Array.from(frame.data),
      });
    }
    if (kind === "ppm") {
      return `data:image/x-portable-pixmap;base64,${bytesToBase64(frameToPpmBytes(frame))}`;
    }
    const canvas = frameToCanvas(frame);
    if (kind === "jpeg" || kind === "jpg") return canvas.toDataURL("image/jpeg", 0.92);
    if (kind === "webp") return canvas.toDataURL("image/webp", 0.92);
    return canvas.toDataURL("image/png");
  };

  const getLinuxPixel = (x, y) => {
    const frame = getLinuxFrame();
    if (!frame) return "";
    const px = Math.floor(Number(x));
    const py = Math.floor(Number(y));
    if (
      !Number.isFinite(px) ||
      !Number.isFinite(py) ||
      px < 0 ||
      py < 0 ||
      px >= frame.width ||
      py >= frame.height
    ) {
      return "";
    }
    const index = (py * frame.width + px) * 4;
    const data = frame.data;
    const hex = (value) => {
      const n = Math.max(0, Math.min(255, Number(value) || 0));
      return (n < 16 ? "0" : "") + n.toString(16);
    };
    return `#${hex(data[index])}${hex(data[index + 1])}${hex(data[index + 2])}`;
  };
}
