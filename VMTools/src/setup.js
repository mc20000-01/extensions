// VM Tools - Core Setup
// Provides VM introspection, frame capture, and cross-mod compatibility

export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("VM Tools must run unsandboxed");
  }

  const vm = Scratch.vm;
  const rt = vm.runtime;
  let recorder = null;
  let recordedFrames = [];

  // Mod detection
  const detectMod = () => {
    const ua = navigator.userAgent.toLowerCase();
    const host = (location.hostname || "").toLowerCase();
    if (host.includes("mistwarp") || host.includes("mistium") || window.MistWarp) return "mistwarp";
    if (host.includes("penguinmod") || window.PenguinMod) return "penguinmod";
    if (host.includes("turbowarp") || window.TurboWarp) return "turbowarp";
    if (host.includes("metawarp") || window.MetaWarp || ua.includes("metawarp")) return "metawarp";
    if (host.includes("phosphor") || window.Phosphor || ua.includes("phosphor")) return "phosphor";
    if (host.includes("forkphorus") || window.Forkphorus || ua.includes("forkphorus")) return "forkphorus";
    if (ua.includes("turbowarp")) return "turbowarp";
    if (ua.includes("penguinmod")) return "penguinmod";
    return "scratch3";
  };

  const currentMod = detectMod();
  let cachedVersion = "";
  const versionLookup = (() => {
    try {
      const fetchFn = Scratch.fetch || fetch;
      return fetchFn(`${location.origin}/version.json`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((info) => {
          if (info && typeof info === "object") {
            cachedVersion = String(info.version || info.id || info.commit || "");
          }
        })
        .catch(() => {});
    } catch {
      return Promise.resolve();
    }
  })();
  const versionText = (mod = currentMod) => {
    const id = normalizeMod(mod);
    const direct =
      id === currentMod
        ? Scratch.version ||
          vm.version ||
          vm.runtime?.version ||
          window.MistWarp?.version ||
          window.TurboWarp?.version ||
          window.PenguinMod?.version ||
          cachedVersion
        : "";
    return direct ? String(direct) : "unknown";
  };

  // Mod restrictions database
  const modRestrictions = {
    turbowarp: {
      customDropdowns: true,
      dynamicMenus: true,
      unsandboxed: true,
      compiler: true,
      webGL: true,
      extensions: true,
      maxClones: 300000,
      maxLists: 200000,
    },
    mistwarp: {
      customDropdowns: true,
      dynamicMenus: true,
      unsandboxed: true,
      compiler: true,
      webGL: true,
      extensions: true,
      maxClones: 300000,
      maxLists: 200000,
    },
    penguinmod: {
      customDropdowns: true,
      dynamicMenus: true,
      unsandboxed: true,
      compiler: true,
      webGL: true,
      extensions: true,
      maxClones: 300000,
      maxLists: 200000,
    },
    metawarp: {
      customDropdowns: false, // Cannot define dropdowns that add/rm indexes
      dynamicMenus: false,
      unsandboxed: true,
      compiler: false,
      webGL: true,
      extensions: true,
      maxClones: 300000,
      maxLists: 200000,
    },
    phosphor: {
      customDropdowns: false,
      dynamicMenus: false,
      unsandboxed: false,
      compiler: false,
      webGL: false,
      extensions: false,
      maxClones: 300,
      maxLists: 200,
    },
    forkphorus: {
      customDropdowns: false,
      dynamicMenus: false,
      unsandboxed: false,
      compiler: false,
      webGL: false,
      extensions: false,
      maxClones: 300,
      maxLists: 200,
    },
    scratch3: {
      customDropdowns: false,
      dynamicMenus: false,
      unsandboxed: false,
      compiler: false,
      webGL: false,
      extensions: false,
      maxClones: 300,
      maxLists: 200,
    },
  };

  // Fracture reporter mappings (Mistium's Fracture compatible)
  const fractureReporters = {
    // Math
    abs: (args) => Math.abs(args[0]),
    sqrt: (args) => Math.sqrt(args[0]),
    sin: (args) => Math.sin(args[0]),
    cos: (args) => Math.cos(args[0]),
    tan: (args) => Math.tan(args[0]),
    asin: (args) => Math.asin(args[0]),
    acos: (args) => Math.acos(args[0]),
    atan: (args) => Math.atan(args[0]),
    ln: (args) => Math.log(args[0]),
    log: (args) => Math.log10(args[0]),
    epow: (args) => Math.exp(args[0]),
    pow: (args) => Math.pow(args[0], args[1]),
    mod: (args) => ((args[0] % args[1]) + args[1]) % args[1],
    round: (args) => Math.round(args[0]),
    floor: (args) => Math.floor(args[0]),
    ceil: (args) => Math.ceil(args[0]),

    // String
    length: (args) => String(args[0]).length,
    letter: (args) => String(args[0])[args[1] - 1] || "",
    join: (args) => args.join(""),
    contains: (args) => String(args[0]).includes(String(args[1])),
    replace: (args) => String(args[0]).replace(String(args[1]), String(args[2])),

    // List
    listLength: (args, util) => {
      const list = util.target.lookupListByName(args[0]);
      return list ? list.value.length : 0;
    },
    listContains: (args, util) => {
      const list = util.target.lookupListByName(args[0]);
      return list ? list.value.includes(args[1]) : false;
    },
    listGet: (args, util) => {
      const list = util.target.lookupListByName(args[0]);
      return list ? list.value[args[1] - 1] : "";
    },

    // VM info
    vmVersion: () => versionText(),
    targetCount: (_, util) => util.target.runtime.targets.length,
    cloneCount: (_, util) => {
      let count = 0;
      for (const target of util.target.runtime.targets) {
        if (target.isClone) count += 1;
      }
      return count;
    },
  };

  const isCompactFormat = (format) => format === "rgba-base64" || format === "rgba64";
  const canvasContexts = new WeakMap();
  const canvasContext = (canvas) => {
    let ctx = canvasContexts.get(canvas);
    if (ctx === undefined) {
      ctx = canvas.getContext("2d");
      canvasContexts.set(canvas, ctx);
    }
    return ctx;
  };

  // Capture frame from canvas/renderer
  const captureCanvas = (format = "png", quality = 0.92) => {
    const canvas = vm.renderer?.canvas || document.querySelector("canvas");
    if (!canvas) return null;

    if (format === "json") {
      const ctx = canvasContext(canvas);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return {
        width: canvas.width,
        height: canvas.height,
        data: Array.from(data.data),
      };
    }
    if (isCompactFormat(format)) {
      const ctx = canvasContext(canvas);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return {
        width: canvas.width,
        height: canvas.height,
        encoding: "base64",
        format: "rgba",
        data: bytesToBase64(data.data),
      };
    }

    const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`;
    return canvas.toDataURL(mime, quality);
  };

  let fullscreenCanvas = null;
  let fullscreenCtx = null;
  const captureFullscreen = (format = "png", quality = 0.92) => {
    if (typeof document === "undefined") return null;
    if (!fullscreenCanvas) {
      fullscreenCanvas = document.createElement("canvas");
      fullscreenCtx = fullscreenCanvas.getContext("2d");
    }
    const width = Math.max(1, Number(window.innerWidth) || 1);
    const height = Math.max(1, Number(window.innerHeight) || 1);
    if (fullscreenCanvas.width !== width) fullscreenCanvas.width = width;
    if (fullscreenCanvas.height !== height) fullscreenCanvas.height = height;
    const ctx = fullscreenCtx;
    if (!ctx) return null;
    ctx.drawWindow?.(window, 0, 0, width, height, "rgba(0,0,0,0)") ||
      ctx.drawImage(document.documentElement, 0, 0, width, height);
    if (format === "json") {
      const d = ctx.getImageData(0, 0, width, height);
      return { width, height, data: Array.from(d.data) };
    }
    if (isCompactFormat(format)) {
      const d = ctx.getImageData(0, 0, width, height);
      return {
        width,
        height,
        encoding: "base64",
        format: "rgba",
        data: bytesToBase64(d.data),
      };
    }
    return fullscreenCanvas.toDataURL(`image/${format}`, quality);
  };

  const normalizeMod = (mod) => {
    const key = String(mod ?? "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "");
    if (key === "scratch" || key === "scratch3" || key === "scratch30") return "scratch3";
    if (key === "penguinmod" || key === "penguin" || key === "pm") return "penguinmod";
    if (key === "mistwarp" || key === "mistium" || key === "mw") return "mistwarp";
    if (key === "turbowarp" || key === "tw") return "turbowarp";
    return key.replace(/mod$/, "");
  };

  const restrictionsFor = (mod) =>
    modRestrictions[normalizeMod(mod)] || modRestrictions.scratch3;

  const findTarget = (runtime, targetId) => {
    const id = String(targetId ?? "").trim();
    if (!id || id === "stage") {
      if (typeof runtime.getTargetForStage === "function") return runtime.getTargetForStage();
      return runtime.targets.find((t) => t.isStage) || null;
    }
    if (typeof runtime.getTargetById === "function") {
      const byId = runtime.getTargetById(id);
      if (byId) return byId;
    }
    return (
      runtime.targets.find(
        (t) => t.id === id || t.name === id || (t.getName && t.getName() === id),
      ) || null
    );
  };

  const toReportValue = (value) =>
    value !== null && typeof value === "object" ? JSON.stringify(value) : value;

  // Embedded VM (iframe based virtual stage)
  const embeddedModDefaults = {
    turbowarp: "https://turbowarp.org/embed.html",
    penguinmod: "https://studio.penguinmod.com/embed.html",
    mistwarp: "https://warp.mistium.com/embed.html",
  };
  const errText = (err) => String(err && err.message ? err.message : err);
  const normalizeEmbeddedMod = (mod) => {
    const key = String(mod ?? "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "");
    if (key === "turbowarp" || key === "tw") return "turbowarp";
    if (key === "penguinmod" || key === "penguin" || key === "pm") return "penguinmod";
    if (key === "mistwarp" || key === "mistium" || key === "mw") return "mistwarp";
    return "turbowarp";
  };
  const buildEmbedUrl = (mod, projectUrl, customBase = "", autoplay = true) => {
    const key = normalizeEmbeddedMod(mod);
    const base = String(customBase || "").trim() || embeddedModDefaults[key];
    const url = new URL(base, "https://turbowarp.org/");
    url.searchParams.set("project_url", String(projectUrl ?? ""));
    url.searchParams.delete("autoplay");
    if (key === "mistwarp") url.searchParams.set("mw_bridge", "1");
    let href = url.href;
    if (autoplay) {
      const hashIndex = href.indexOf("#");
      const body = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
      const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
      href = `${body}${body.includes("?") ? "&" : "?"}autoplay${hash}`;
    }
    return href;
  };
  const bytesToBase64 = (bytes) => {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };
  const textToDataUrl = (text, mime = "application/json") =>
    `data:${mime};base64,${bytesToBase64(new TextEncoder().encode(String(text)))}`;
  const jsonToDataUrl = (projectJson) =>
    textToDataUrl(JSON.stringify(projectJson), "application/json");
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const buildZip = (entries) => {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const [name, value] of entries) {
      const nameBytes = encoder.encode(name);
      const data = value instanceof Uint8Array ? value : new Uint8Array(value);
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);
      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    }
    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + centralSize + eocd.length);
    let pos = 0;
    for (const part of localParts) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);
    return out;
  };
  const projectToDataUrl = (projectJson, assets = new Map()) => {
    const entries = [
      ["project.json", new TextEncoder().encode(JSON.stringify(projectJson))],
    ];
    for (const [name, data] of assets) {
      entries.push([name, data instanceof Uint8Array ? data : new Uint8Array(data)]);
    }
    return `data:application/zip;base64,${bytesToBase64(buildZip(entries))}`;
  };
  let fractchModule = null;
  const loadFractch = async () => {
    if (fractchModule) return fractchModule;
    const urls = [
      "https://cdn.jsdelivr.net/gh/Mistium/FRACTCH@61f0fc08e275bc7bd068ef81a6756dac13e25fd3/src/browser.js",
      "https://cdn.jsdelivr.net/gh/Mistium/FRACTCH@main/src/browser.js",
      "https://raw.githack.com/Mistium/FRACTCH/main/src/browser.js",
    ];
    let lastErr = null;
    for (const url of urls) {
      try {
        const mod = await import(url);
        if (mod && typeof mod.filesToProject === "function") {
          fractchModule = mod;
          return mod;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`could not load Fractch (${errText(lastErr)})`);
  };
  const parseNameList = (value) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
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
  const listWantsNone = (names) =>
    Boolean(
      names &&
        names.some((name) => {
          const low = name.toLowerCase();
          return low === "none" || low === "off" || low === "-";
        }),
    );
  const listWantsAll = (names) =>
    !names ||
    names.some((name) => {
      const low = name.toLowerCase();
      return name === "*" || low === "all" || low === "on";
    });
  const runtimePassthrough = () => {
    const vars = [];
    const lists = [];
    const seen = new Set();
    const targets = [];
    const stage = rt.getTargetForStage ? rt.getTargetForStage() : null;
    if (stage) targets.push(stage);
    for (const target of rt.targets || []) {
      if (target && target !== stage) targets.push(target);
    }
    for (const target of targets) {
      const map = (target && target.variables) || {};
      for (const key of Object.keys(map)) {
        const variable = map[key];
        if (!variable) continue;
        const id = String(variable.id ?? key);
        if (seen.has(id)) continue;
        seen.add(id);
        const name = String(variable.name ?? id);
        if (variable.type === "list" || Array.isArray(variable.value)) {
          lists.push({ id, name, value: Array.from(variable.value || []) });
        } else {
          vars.push({ id, name, value: variable.value });
        }
      }
    }
    return { vars, lists };
  };
  const selectPassthrough = (items, names) => {
    if (listWantsNone(names)) return [];
    if (listWantsAll(names)) return items;
    const wanted = new Set(names);
    return items.filter((item) => wanted.has(item.name) || wanted.has(item.id));
  };
  const injectPassthrough = (projectJson, varsArg, listsArg) => {
    if (!projectJson || !Array.isArray(projectJson.targets)) return projectJson;
    const all = runtimePassthrough();
    const vars = selectPassthrough(all.vars, parseNameList(varsArg));
    const lists = selectPassthrough(all.lists, parseNameList(listsArg));
    if (!vars.length && !lists.length) return projectJson;
    const stage =
      projectJson.targets.find((target) => target && target.isStage) ||
      projectJson.targets[0];
    if (!stage) return projectJson;
    if (!stage.variables || typeof stage.variables !== "object") stage.variables = {};
    if (!stage.lists || typeof stage.lists !== "object") stage.lists = {};
    const used = new Set();
    for (const target of projectJson.targets) {
      for (const id of Object.keys((target && target.variables) || {})) used.add(id);
      for (const id of Object.keys((target && target.lists) || {})) used.add(id);
    }
    let made = 0;
    const freshId = (prefix, wanted) => {
      if (wanted && !used.has(wanted)) {
        used.add(wanted);
        return wanted;
      }
      let id = `${prefix}${Date.now().toString(36)}${made++}`;
      while (used.has(id)) id += "_";
      used.add(id);
      return id;
    };
    const updateEntry = (kind, item, serialized) => {
      let matched = false;
      for (const target of projectJson.targets) {
        const bucket = target && target[kind];
        if (!bucket || typeof bucket !== "object") continue;
        for (const id of Object.keys(bucket)) {
          if (id === item.id) {
            bucket[id] = serialized;
            matched = true;
          }
        }
      }
      if (!matched) {
        for (const target of projectJson.targets) {
          const bucket = target && target[kind];
          if (!bucket || typeof bucket !== "object") continue;
          for (const id of Object.keys(bucket)) {
            const entry = bucket[id];
            const name = Array.isArray(entry) ? entry[0] : entry && entry.name;
            if (String(name ?? "") === item.name) {
              bucket[id] = serialized;
              matched = true;
            }
          }
        }
      }
      if (!matched) {
        const id = freshId(kind === "variables" ? "vmvar_" : "vmlist_", item.id);
        stage[kind][id] = serialized;
      }
    };
    for (const variable of vars) {
      updateEntry("variables", variable, [variable.name, variable.value]);
    }
    for (const list of lists) {
      updateEntry("lists", list, [list.name, list.value]);
    }
    return projectJson;
  };
  const entriesToDataUrl = (entries) =>
    `data:application/zip;base64,${bytesToBase64(buildZip(Array.from(entries.entries())))}`;
  const dataUrlToBytes = (url) => {
    const comma = url.indexOf(",");
    if (comma < 0) throw new Error("invalid data URL");
    const meta = url.slice(0, comma);
    const body = url.slice(comma + 1);
    if (/;base64/i.test(meta)) {
      const raw = atob(body.replace(/\s+/g, ""));
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
      return out;
    }
    return new TextEncoder().encode(decodeURIComponent(body));
  };
  const inflateRaw = async (bytes) => {
    const DS = window.DecompressionStream;
    if (!DS) throw new Error("this browser cannot decompress sb3 files");
    const stream = new Blob([bytes]).stream().pipeThrough(new DS("deflate-raw"));
    const buffer = await new window.Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  };
  const parseZip = async (bytes) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    const min = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= min; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("invalid sb3 archive");
    const count = view.getUint16(eocd + 10, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    const entries = new Map();
    let pos = centralOffset;
    const decoder = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = bytes.subarray(dataStart, dataStart + compSize);
      entries.set(name, method === 0 ? compressed : await inflateRaw(compressed));
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  };
  const fetchPassthroughProject = async (projectUrl, varsArg, listsArg) => {
    const varsNames = parseNameList(varsArg);
    const listsNames = parseNameList(listsArg);
    if (listWantsNone(varsNames) && listWantsNone(listsNames)) return projectUrl;
    try {
      let bytes;
      if (/^data:/i.test(projectUrl)) {
        bytes = dataUrlToBytes(projectUrl);
      } else {
        const response = await Scratch.fetch(projectUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        bytes = new Uint8Array(await response.arrayBuffer());
      }
      const isZip =
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04;
      if (isZip) {
        const entries = await parseZip(bytes);
        const projectBytes = entries.get("project.json");
        if (!projectBytes) throw new Error("archive has no project.json");
        const projectJson = JSON.parse(new TextDecoder().decode(projectBytes));
        injectPassthrough(projectJson, varsArg, listsArg);
        entries.set("project.json", new TextEncoder().encode(JSON.stringify(projectJson)));
        return entriesToDataUrl(entries);
      }
      const projectJson = JSON.parse(new TextDecoder().decode(bytes));
      if (!projectJson || !Array.isArray(projectJson.targets)) {
        return projectUrl;
      }
      injectPassthrough(projectJson, varsArg, listsArg);
      const assets = new Map();
      let base = null;
      try {
        base = new URL(projectUrl, document.baseURI || location.href);
      } catch {
        base = null;
      }
      if (base) {
        const wanted = new Set();
        for (const target of projectJson.targets) {
          for (const item of [...(target.costumes || []), ...(target.sounds || [])]) {
            if (item && typeof item.md5ext === "string") wanted.add(item.md5ext);
          }
        }
        for (const md5ext of wanted) {
          try {
            const assetUrl = new URL(md5ext, base).href;
            const response = await Scratch.fetch(assetUrl);
            if (response.ok) assets.set(md5ext, new Uint8Array(await response.arrayBuffer()));
          } catch {
            // Keep going: the VM can still try the original asset URL.
          }
        }
      }
      return projectToDataUrl(projectJson, assets);
    } catch {
      return projectUrl;
    }
  };
  const fractchToDataUrl = async (code, varsArg, listsArg) => {
    const text = String(code ?? "").trim() || "when flag {\\n}\\n";
    const Fractch = await loadFractch();
    const result = await Fractch.filesToProject(new Map([["Stage/main.fractch", text]]));
    const errors = (result.diagnostics || []).filter((d) => d.severity === "error");
    if (errors.length) throw new Error(errors[0].message || "fractch could not build the project");
    injectPassthrough(result.projectJson, varsArg, listsArg);
    return projectToDataUrl(result.projectJson, result.assets || new Map());
  };

  let customEmbedUrl = "";
  let embeddedBootToken = 0;
  const embedded = {
    iframe: null,
    raf: 0,
    mod: "",
    sourceKind: "",
    projectUrl: "",
    embedUrl: "",
    x: 0,
    y: 0,
    w: 480,
    h: 360,
    running: false,
    ready: false,
    lastError: "",
    lastCapture: "",
    metadata: null,
    stageWidth: 480,
    stageHeight: 360,
  };
  const numberOr = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const updateEmbeddedLayout = () => {
    const frame = embedded.iframe;
    if (!frame) return;
    const canvas = vm.renderer?.canvas || document.querySelector("canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const sw = numberOr(rt.stageWidth, numberOr(canvas.width, 480)) || 480;
    const sh = numberOr(rt.stageHeight, numberOr(canvas.height, 360)) || 360;
    const left = rect.left + (embedded.x * rect.width) / sw;
    const top = rect.top + (embedded.y * rect.height) / sh;
    frame.style.left = `${left}px`;
    frame.style.top = `${top}px`;
    frame.style.width = `${Math.max(1, (embedded.w * rect.width) / sw)}px`;
    frame.style.height = `${Math.max(1, (embedded.h * rect.height) / sh)}px`;
  };
  const stopEmbeddedRaf = () => {
    if (embedded.raf) cancelAnimationFrame(embedded.raf);
    embedded.raf = 0;
  };
  const startEmbeddedRaf = () => {
    stopEmbeddedRaf();
    const tick = () => {
      if (!embedded.iframe) return;
      updateEmbeddedLayout();
      embedded.raf = requestAnimationFrame(tick);
    };
    embedded.raf = requestAnimationFrame(tick);
  };
  const removeEmbeddedFrame = () => {
    finishEmbeddedRun("embedded vm was replaced");
    stopEmbeddedRaf();
    const frame = embedded.iframe;
    embedded.iframe = null;
    if (frame) {
      try {
        frame.src = "about:blank";
      } catch {
        // Ignore cleanup errors.
      }
      frame.remove();
    }
    embedded.running = false;
    embedded.ready = false;
    embedded.lastCapture = "";
    embedded.metadata = null;
    embedded.stageWidth = 480;
    embedded.stageHeight = 360;
  };
  const stopEmbeddedVM = () => {
    embeddedBootToken++;
    finishEmbeddedRun("embedded vm was stopped");
    removeEmbeddedFrame();
    embedded.mod = "";
    embedded.sourceKind = "";
    embedded.projectUrl = "";
    embedded.embedUrl = "";
    embedded.lastError = "";
  };
  const blobToDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("could not read project data"));
      reader.readAsDataURL(blob);
    });
  const resolveEmbeddedProject = async (
    sourceArg,
    forcedKind = "",
    varsArg = "",
    listsArg = "",
  ) => {
    const text = String(sourceArg ?? "").trim();
    if (!text) {
      embedded.sourceKind = "fractch";
      return fractchToDataUrl("when flag {\n}\n", varsArg, listsArg);
    }
    if (forcedKind === "local") {
      embedded.sourceKind = "url";
      return text;
    }
    if (forcedKind === "fractch") {
      embedded.sourceKind = "fractch";
      return fractchToDataUrl(text, varsArg, listsArg);
    }
    if (/^(?:https?:|data:|blob:)/i.test(text)) {
      embedded.sourceKind = "url";
      return await fetchPassthroughProject(text, varsArg, listsArg);
    }
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/.*)?$/i.test(text)) {
      embedded.sourceKind = "url";
      return await fetchPassthroughProject(`https://${text}`, varsArg, listsArg);
    }
    if (text.startsWith("{") || text.startsWith("[")) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        throw new Error(`invalid project JSON: ${errText(err)}`);
      }
      if (!parsed || !Array.isArray(parsed.targets)) {
        throw new Error("project JSON needs a targets array");
      }
      embedded.sourceKind = "json";
      injectPassthrough(parsed, varsArg, listsArg);
      return jsonToDataUrl(parsed);
    }
    embedded.sourceKind = "fractch";
    return fractchToDataUrl(text, varsArg, listsArg);
  };
  const createEmbeddedFrame = (embedUrl) => {
    const frame = document.createElement("iframe");
    frame.allow = "autoplay; fullscreen; gamepad; camera; microphone";
    frame.allowFullscreen = true;
    frame.setAttribute("scrolling", "no");
    frame.setAttribute("title", "Embedded VM");
    frame.style.cssText =
      "position:fixed;border:0;background:#000;z-index:2147483000;border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,.45);";
    frame.addEventListener("load", () => {
      if (embedded.iframe !== frame) return;
      embedded.ready = true;
      embedded.lastError = "";
      updateEmbeddedLayout();
    });
    frame.addEventListener("error", () => {
      if (embedded.iframe !== frame) return;
      embedded.lastError = "could not load embedded vm";
    });
    (document.body || document.documentElement).appendChild(frame);
    embedded.iframe = frame;
    embedded.embedUrl = embedUrl;
    embedded.running = true;
    frame.src = embedUrl;
    updateEmbeddedLayout();
    startEmbeddedRaf();
  };
  const BLANK_SVG_NS = "http" + "://www.w3.org/2000/svg";
  const BLANK_SVG =
    `<svg xmlns="${BLANK_SVG_NS}" width="480" height="360"><rect width="100%" height="100%" fill="white"/></svg>`;
  const BLANK_SVG_ID = "c3d7ff782edb43ba0e0a79849362613c";
  const makeBlankCostume = () => ({
    assetId: BLANK_SVG_ID,
    name: "blank",
    bitmapResolution: 1,
    md5ext: `${BLANK_SVG_ID}.svg`,
    dataFormat: "svg",
    rotationCenterX: 240,
    rotationCenterY: 180,
  });
  const readLiteralInput = (block, key, source) => {
    const input = block && block.inputs && block.inputs[key];
    if (!Array.isArray(input)) return null;
    const value = input[1];
    if (typeof value === "string") {
      const child = source[value];
      if (!child || Array.isArray(child)) return null;
      const fields = child.fields || {};
      for (const fieldKey of Object.keys(fields)) {
        const field = fields[fieldKey];
        if (Array.isArray(field) && field.length) return String(field[0]);
      }
      return null;
    }
    if (Array.isArray(value)) {
      if (value[0] === 10 || value[0] === 11 || value[0] === 12) {
        return String(value[1]);
      }
    }
    return null;
  };
  const replaceBlockWithLiteral = (block, value) => ({
    opcode: "operator_join",
    next: null,
    parent: block.parent,
    inputs: {
      STRING1: [1, [10, ""]],
      STRING2: [1, [10, String(value)]],
    },
    fields: {},
    shadow: false,
    topLevel: false,
  });
  const rewriteInnerBlocks = (collected, modArg) => {
    const innerMod = normalizeEmbeddedMod(modArg);
    for (const id of Object.keys(collected)) {
      const block = collected[id];
      if (!block || block.opcode !== "vmtools_getVMInfo") continue;
      const info = readLiteralInput(block, "INFO_TYPE", collected);
      if (info === "mod") {
        collected[id] = replaceBlockWithLiteral(block, innerMod);
      } else if (info === "version") {
        collected[id] = replaceBlockWithLiteral(block, versionText(innerMod));
      } else if (info === "timer") {
        collected[id] = {
          opcode: "sensing_timer",
          next: null,
          parent: block.parent,
          inputs: {},
          fields: {},
          shadow: false,
          topLevel: false,
        };
      }
    }
  };
  const buildBlocksVMProject = (
    util,
    varsArg = "",
    listsArg = "",
    modArg = "turboWarp",
    runId = "run",
  ) => {
    const thread = util && util.thread;
    const cid =
      thread && typeof thread.peekStack === "function" ? thread.peekStack() : null;
    if (!cid) throw new Error("could not read the block body");
    if (typeof vm.toJSON !== "function") {
      throw new Error("this vm cannot serialize the project");
    }
    const template = JSON.parse(vm.toJSON());
    const target = util.target;
    const targetName =
      target && target.isStage
        ? "Stage"
        : target &&
          (typeof target.getName === "function"
            ? target.getName()
            : target.sprite && target.sprite.name);
    const targetJson = (template.targets || []).find(
      (t) =>
        t &&
        Boolean(t.isStage) === Boolean(target && target.isStage) &&
        (t.isStage || t.name === targetName),
    );
    if (!targetJson || !targetJson.blocks) {
      throw new Error("could not find the current target in the project");
    }
    const cblock = targetJson.blocks[cid];
    if (!cblock || Array.isArray(cblock)) {
      throw new Error("could not read the c block");
    }
    const sub = cblock.inputs && cblock.inputs.SUBSTACK;
    let rootId = Array.isArray(sub) ? sub[1] : sub && sub.block;
    if (typeof rootId !== "string") rootId = null;
    const collected = {};
    const srcBlocks = targetJson.blocks;
    const collect = (id) => {
      if (!id || collected[id] || !srcBlocks[id] || Array.isArray(srcBlocks[id])) {
        return;
      }
      const block = JSON.parse(JSON.stringify(srcBlocks[id]));
      collected[id] = block;
      const inputs = block.inputs || {};
      for (const key in inputs) {
        const input = inputs[key];
        if (!Array.isArray(input)) continue;
        for (let i = 1; i < input.length; i++) {
          const value = input[i];
          if (typeof value === "string" && srcBlocks[value]) collect(value);
        }
      }
      if (block.next) collect(block.next);
    };
    collect(rootId);
    rewriteInnerBlocks(collected, modArg);
    const variables = {};
    const lists = {};
    const broadcasts = {};
    for (const t of template.targets || []) {
      Object.assign(variables, t.variables || {});
      Object.assign(lists, t.lists || {});
      Object.assign(broadcasts, t.broadcasts || {});
    }
    let hatId = "__vm_flag";
    while (srcBlocks[hatId] || collected[hatId]) hatId += "_";
    for (const id in collected) {
      const block = collected[id];
      block.parent = block.parent === cid ? hatId : block.parent;
      block.topLevel = false;
    }
    const blocks = {
      [hatId]: {
        opcode: "event_whenflagclicked",
        next: null,
        parent: null,
        inputs: {},
        fields: {},
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0,
      },
    };
    if (rootId && collected[rootId]) {
      collected[rootId].parent = hatId;
      blocks[hatId].next = rootId;
    }
    for (const id in collected) blocks[id] = collected[id];
    const core = [
      "argument",
      "colour",
      "control",
      "data",
      "event",
      "looks",
      "math",
      "motion",
      "operator",
      "procedures",
      "sensing",
      "sound",
    ];
    const extensions = new Set();
    for (const block of Object.values(collected)) {
      const prefix = String(block.opcode || "").split("_")[0];
      if (prefix && !core.includes(prefix)) extensions.add(prefix);
    }
    extensions.add("iframe");
    let bridgeSeq = 0;
    const freshBlockId = (prefix) => {
      let id = `${prefix}${bridgeSeq++}`;
      while (blocks[id] || collected[id]) id = `${prefix}${bridgeSeq++}`;
      return id;
    };
    let sequenceTail = null;
    if (rootId && collected[rootId]) {
      sequenceTail = rootId;
      while (blocks[sequenceTail] && blocks[sequenceTail].next) {
        sequenceTail = blocks[sequenceTail].next;
      }
    }
    const appendBlock = (blockId) => {
      if (sequenceTail) {
        blocks[sequenceTail].next = blockId;
        blocks[blockId].parent = sequenceTail;
      } else {
        blocks[hatId].next = blockId;
        blocks[blockId].parent = hatId;
      }
      sequenceTail = blockId;
    };
    const makeBlock = (prefix, block) => {
      const id = freshBlockId(prefix);
      blocks[id] = {
        next: null,
        parent: null,
        inputs: {},
        fields: {},
        shadow: false,
        topLevel: false,
        ...block,
      };
      return id;
    };
    const makeJoin = (leftInput, rightInput, parent) =>
      makeBlock("__vm_join", {
        opcode: "operator_join",
        parent,
        inputs: { STRING1: leftInput, STRING2: rightInput },
      });
    const makeVariableReporter = (name, id, parent) =>
      makeBlock("__vm_var", {
        opcode: "data_variable",
        parent,
        fields: { VARIABLE: [name, id] },
      });
    const makeListLengthReporter = (list, parent) =>
      makeBlock("__vm_listlen", {
        opcode: "data_lengthoflist",
        parent,
        fields: { LIST: [list.name, list.id] },
      });
    const makeSend = (parent = null) =>
      makeBlock("__vm_send", {
        opcode: "iframe_sendMessageParent",
        parent,
      });
    const passthroughAll = runtimePassthrough();
    const passedVars = selectPassthrough(passthroughAll.vars, parseNameList(varsArg));
    const passedLists = selectPassthrough(passthroughAll.lists, parseNameList(listsArg));
    for (const item of passedVars) {
      if (!variables[item.id]) variables[item.id] = [item.name, item.value];
      const prefix = `vmtools-run|${runId}|v|${encodeURIComponent(item.id)}|${encodeURIComponent(item.name)}|`;
      const sendId = makeSend();
      const joinId = makeJoin([1, [10, prefix]], [10, ""], sendId);
      const varId = makeVariableReporter(item.name, item.id, joinId);
      blocks[joinId].inputs.STRING2 = [3, varId, [10, ""]];
      blocks[sendId].inputs.MESSAGE = [3, joinId, [10, ""]];
      appendBlock(sendId);
    }
    for (const item of passedLists) {
      if (!lists[item.id]) lists[item.id] = [item.name, item.value];
      const encId = encodeURIComponent(item.id);
      const encName = encodeURIComponent(item.name);
      const lengthPrefix = `vmtools-run|${runId}|ll|${encId}|${encName}|`;
      const lenSendId = makeSend();
      const lenJoinId = makeJoin([1, [10, lengthPrefix]], [10, ""], lenSendId);
      const lenValueId = makeListLengthReporter(item, lenJoinId);
      blocks[lenJoinId].inputs.STRING2 = [3, lenValueId, [10, ""]];
      blocks[lenSendId].inputs.MESSAGE = [3, lenJoinId, [10, ""]];
      appendBlock(lenSendId);
      const loopVarName = `__vmtools_i_${bridgeSeq}`;
      const loopVarId = loopVarName;
      variables[loopVarId] = [loopVarName, 0];
      const loopId = makeBlock("__vm_loop", {
        opcode: "control_for_each",
        fields: { VARIABLE: [loopVarName, loopVarId] },
      });
      const itemPrefix = `vmtools-run|${runId}|l|${encId}|${encName}|`;
      const sendId = makeSend(loopId);
      const prefixJoin = makeJoin([1, [10, itemPrefix]], [10, ""], sendId);
      const index1 = makeVariableReporter(loopVarName, loopVarId, prefixJoin);
      blocks[prefixJoin].inputs.STRING2 = [3, index1, [10, ""]];
      const sepJoin = makeJoin([3, prefixJoin, [10, ""]], [1, [10, "|"]], sendId);
      const index2 = makeVariableReporter(loopVarName, loopVarId, sepJoin);
      const itemJoin = makeJoin([3, sepJoin, [10, ""]], [10, ""], sendId);
      const itemBlockId = makeBlock("__vm_listitem", {
        opcode: "data_itemoflist",
        parent: itemJoin,
        inputs: { INDEX: [3, index2, [7, "1"]] },
        fields: { LIST: [item.name, item.id] },
      });
      blocks[itemJoin].inputs.STRING2 = [3, itemBlockId, [10, ""]];
      blocks[sendId].inputs.MESSAGE = [3, itemJoin, [10, ""]];
      const loopLenId = makeListLengthReporter(item, loopId);
      blocks[loopId].inputs = {
        SUBSTACK: [2, sendId],
        NUMBER: [3, loopLenId, [6, "10"]],
      };
      appendBlock(loopId);
    }
    const doneId = makeSend();
    blocks[doneId].inputs.MESSAGE = [1, [10, `vmtools-run|${runId}|done`]];
    appendBlock(doneId);
    const costume = makeBlankCostume();
    const stage = {
      isStage: true,
      name: "Stage",
      variables,
      lists,
      broadcasts,
      blocks: {},
      comments: {},
      currentCostume: 0,
      costumes: [costume],
      sounds: [],
      volume: 100,
      layerOrder: 0,
      tempo: 60,
      videoTransparency: 50,
      videoState: "on",
      textToSpeechLanguage: null,
    };
    const sprite = {
      isStage: false,
      name: "VM",
      variables: {},
      lists: {},
      broadcasts: {},
      blocks,
      comments: {},
      currentCostume: 0,
      costumes: [costume],
      sounds: [],
      volume: 100,
      layerOrder: 1,
      visible: true,
      x: 0,
      y: 0,
      size: 100,
      direction: 90,
      draggable: false,
      rotationStyle: "all around",
    };
    const project = {
      targets: [stage, sprite],
      monitors: [],
      extensions: Array.from(extensions),
      extensionURLs: { iframe: "https://extensions.turbowarp.org/iframe.js" },
      meta: { semver: "3.0.0", vm: "0.2.0", agent: "" },
    };
    try {
      const extUrls = vm.extensionManager?.getExtensionURLs?.() || {};
      for (const id of extensions) {
        if (!project.extensionURLs[id] && extUrls[id]) project.extensionURLs[id] = extUrls[id];
      }
    } catch {
      // Keep the built-in iframe URL when extension URLs are not available.
    }
    injectPassthrough(project, varsArg, listsArg);
    return projectToDataUrl(
      project,
      new Map([[`${BLANK_SVG_ID}.svg`, new TextEncoder().encode(BLANK_SVG)]]),
    );
  };
  let embeddedRun = null;
  const finishEmbeddedRun = (message = "") => {
    if (!embeddedRun) return;
    const run = embeddedRun;
    embeddedRun = null;
    if (run.timer) clearTimeout(run.timer);
    if (message) embedded.lastError = message;
    run.resolve();
  };
  const findRuntimeVariable = (id, name) => {
    const wantedId = String(id ?? "");
    const wantedName = String(name ?? "");
    for (const target of rt.targets || []) {
      for (const key of Object.keys((target && target.variables) || {})) {
        const variable = target.variables[key];
        if (!variable) continue;
        if (String(variable.id ?? key) === wantedId) return variable;
      }
    }
    if (!wantedName) return null;
    for (const target of rt.targets || []) {
      for (const key of Object.keys((target && target.variables) || {})) {
        const variable = target.variables[key];
        if (variable && String(variable.name ?? "") === wantedName) return variable;
      }
    }
    return null;
  };
  const applyEmbeddedRun = (run) => {
    for (const entry of run.vars.values()) {
      const variable = findRuntimeVariable(entry.id, entry.name);
      if (variable && variable.type !== "list") variable.value = entry.value;
    }
    for (const entry of run.lists.values()) {
      const variable = findRuntimeVariable(entry.id, entry.name);
      if (!variable) continue;
      const length =
        entry.length === null ? entry.items.length : Math.max(0, entry.length);
      const values = [];
      for (let i = 0; i < length; i++) {
        values.push(entry.items[i] === undefined ? "" : entry.items[i]);
      }
      if (variable.type === "list" || Array.isArray(variable.value)) {
        variable.value = values;
      }
    }
  };
  let embeddedRunSeq = 0;
  const handleEmbeddedRunMessage = (raw) => {
    if (!embeddedRun || !raw.startsWith(`vmtools-run|`)) return false;
    const parts = raw.split("|");
    if (parts[1] !== embeddedRun.id) return true;
    const run = embeddedRun;
    const kind = parts[2];
    if (kind === "done") {
      applyEmbeddedRun(run);
      finishEmbeddedRun();
      return true;
    }
    if (kind === "v") {
      const id = decodeURIComponent(parts[3] || "");
      const name = decodeURIComponent(parts[4] || "");
      run.vars.set(id || name, { id, name, value: parts.slice(5).join("|") });
      return true;
    }
    if (kind === "ll") {
      const id = decodeURIComponent(parts[3] || "");
      const name = decodeURIComponent(parts[4] || "");
      const length = Math.max(0, Math.floor(Number(parts.slice(5).join("|")) || 0));
      let entry = run.lists.get(id || name);
      if (!entry) {
        entry = { id, name, length, items: [] };
        run.lists.set(id || name, entry);
      } else {
        entry.length = length;
      }
      return true;
    }
    if (kind === "l") {
      const id = decodeURIComponent(parts[3] || "");
      const name = decodeURIComponent(parts[4] || "");
      const index = Math.max(1, Math.floor(Number(parts[5]) || 1));
      let entry = run.lists.get(id || name);
      if (!entry) {
        entry = { id, name, length: null, items: [] };
        run.lists.set(id || name, entry);
      }
      entry.items[index - 1] = parts.slice(6).join("|");
      return true;
    }
    return true;
  };
  const runInVM = (modArg, util, varsArg = "", listsArg = "") => {
    try {
      const runId = `r${++embeddedRunSeq}`;
      const dataUrl = buildBlocksVMProject(util, varsArg, listsArg, modArg, runId);
      const x = embedded.running ? embedded.x : 0;
      const y = embedded.running ? embedded.y : 0;
      const w = embedded.running ? embedded.w : 480;
      const h = embedded.running ? embedded.h : 360;
      finishEmbeddedRun("embedded vm was replaced");
      bootEmbeddedVM(modArg, dataUrl, x, y, w, h, varsArg, listsArg, "local");
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          finishEmbeddedRun("embedded vm did not send results");
        }, 20000);
        embeddedRun = {
          id: runId,
          timer,
          resolve,
          vars: new Map(),
          lists: new Map(),
        };
      });
    } catch (err) {
      embedded.lastError = errText(err);
      embedded.running = false;
      embedded.ready = false;
      return Promise.resolve();
    }
  };
  const bootEmbeddedVM = async (
    modArg,
    sourceArg,
    xArg,
    yArg,
    wArg,
    hArg,
    varsArg = "",
    listsArg = "",
    forcedKind = "",
  ) => {
    const token = ++embeddedBootToken;
    removeEmbeddedFrame();
    embedded.mod = normalizeEmbeddedMod(modArg);
    embedded.x = numberOr(xArg, 0);
    embedded.y = numberOr(yArg, 0);
    embedded.w = Math.max(32, numberOr(wArg, 480));
    embedded.h = Math.max(32, numberOr(hArg, 360));
    embedded.lastError = "";
    embedded.projectUrl = "";
    embedded.embedUrl = "";
    embedded.sourceKind = "";
    try {
      const projectUrl = await resolveEmbeddedProject(
        sourceArg,
        forcedKind,
        varsArg,
        listsArg,
      );
      if (token !== embeddedBootToken) return;
      const embedUrl = buildEmbedUrl(
        embedded.mod,
        projectUrl,
        customEmbedUrl || embeddedModDefaults[embedded.mod],
      );
      embedded.projectUrl = projectUrl;
      embedded.embedUrl = embedUrl;
      createEmbeddedFrame(embedUrl);
    } catch (err) {
      if (token !== embeddedBootToken) return;
      embedded.running = false;
      embedded.ready = false;
      embedded.lastError = errText(err);
    }
  };
  const loadEmbeddedProject = (sourceArg, varsArg = "", listsArg = "") => {
    if (!embedded.mod) {
      embedded.lastError = "no embedded vm is open";
      return undefined;
    }
    return bootEmbeddedVM(
      embedded.mod,
      sourceArg,
      embedded.x,
      embedded.y,
      embedded.w,
      embedded.h,
      varsArg,
      listsArg,
    );
  };
  const embedCurrentProject = async (
    modArg,
    xArg,
    yArg,
    wArg,
    hArg,
    varsArg = "",
    listsArg = "",
  ) => {
    try {
      if (typeof vm.saveProjectSb3 !== "function") {
        throw new Error("this vm cannot save the current project");
      }
      embedded.lastError = "saving current project...";
      const saved = await vm.saveProjectSb3();
      let dataUrl = "";
      if (typeof saved === "string") {
        dataUrl = saved;
      } else if (saved instanceof Blob) {
        dataUrl = await blobToDataUrl(saved);
      } else if (saved && typeof saved.arrayBuffer === "function") {
        const bytes = new Uint8Array(await saved.arrayBuffer());
        dataUrl = `data:application/x.scratch.sb3;base64,${bytesToBase64(bytes)}`;
      } else {
        throw new Error("saveProjectSb3 returned no project data");
      }
      const source = await fetchPassthroughProject(dataUrl, varsArg, listsArg);
      await bootEmbeddedVM(
        modArg,
        source,
        xArg,
        yArg,
        wArg,
        hArg,
        varsArg,
        listsArg,
        "local",
      );
    } catch (err) {
      embedded.lastError = errText(err);
      embedded.running = false;
      embedded.ready = false;
    }
  };
  const restartEmbeddedVM = () => {
    if (!embedded.iframe || !embedded.embedUrl) {
      embedded.lastError = "no embedded vm is running";
      return;
    }
    embedded.ready = false;
    embedded.lastError = "";
    embedded.iframe.src = embedded.embedUrl;
  };
  const requestEmbeddedCapture = () => {
    if (!embedded.iframe || !embedded.iframe.contentWindow) {
      embedded.lastError = "no embedded vm is running";
      return;
    }
    try {
      embedded.iframe.contentWindow.postMessage({ type: "mw:capture-stage" }, "*");
    } catch (err) {
      embedded.lastError = errText(err);
    }
  };
  const embeddedInfo = () => ({
    mod: embedded.mod,
    running: embedded.running,
    ready: embedded.ready,
    x: embedded.x,
    y: embedded.y,
    width: embedded.w,
    height: embedded.h,
    sourceKind: embedded.sourceKind,
    hasProject: Boolean(embedded.projectUrl),
    projectUrlLength: embedded.projectUrl.length,
    stageWidth: embedded.stageWidth,
    stageHeight: embedded.stageHeight,
    hasCapture: Boolean(embedded.lastCapture),
    metadata: embedded.metadata,
    lastError: embedded.lastError,
  });
  window.addEventListener("message", (event) => {
    const frame = embedded.iframe;
    if (!frame || !event.source || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (typeof data === "string") {
      handleEmbeddedRunMessage(data);
      return;
    }
    if (!data || typeof data !== "object") return;
    switch (data.type) {
      case "mw:embed-ready":
        embedded.ready = true;
        embedded.lastError = "";
        break;
      case "mw:stage-size":
        embedded.stageWidth = numberOr(data.width, embedded.stageWidth);
        embedded.stageHeight = numberOr(data.height, embedded.stageHeight);
        break;
      case "mw:project-metadata":
        embedded.metadata = data;
        break;
      case "mw:stage-capture":
        if (data.dataURL) embedded.lastCapture = String(data.dataURL);
        else if (data.error) embedded.lastError = "embedded vm stage capture failed";
        break;
      case "mw:diagnostic":
        if (
          data.diagnostic &&
          (data.diagnostic.type === "crash" || data.diagnostic.type === "error")
        ) {
          embedded.lastError = String(
            data.diagnostic.error || data.diagnostic.message || "embedded vm error",
          );
        }
        break;
      default:
        break;
    }
  });

  // Export for blocks
  window.__VM_TOOLS__ = {
    vm,
    rt,
    currentMod,
    versionText,
    modRestrictions,
    normalizeMod,
    restrictionsFor,
    findTarget,
    toReportValue,
    fractureReporters,
    captureCanvas,
    captureFullscreen,
    recordedFrames: () => recordedFrames,
    setRecorder: (r) => {
      if (recorder && recorder !== r) clearInterval(recorder);
      recorder = r;
    },
    getRecorder: () => recorder,
    embeddedState: () => embedded,
    embeddedInfo,
    setEmbeddedUrl: (url) => {
      customEmbedUrl = String(url ?? "").trim();
    },
    bootEmbeddedVM,
    runInVM,
    embedCurrentProject,
    loadEmbeddedProject,
    restartEmbeddedVM,
    stopEmbeddedVM,
    requestEmbeddedCapture,
  };
}