export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Assets must run unsandboxed");
  }

  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const storage = runtime.storage;
  const Cast = Scratch.Cast;
  const fetchImpl =
    Scratch.fetch ||
    (typeof window !== "undefined" && window.fetch ? window.fetch.bind(window) : null);

  const kept = new Map();
  const IMAGE_TYPE_BY_EXTENSION = {
    png: "image/png",
    svg: "image/svg+xml",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    jfif: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
  };
  const BITMAP_TYPES = new Set([
    "image/png",
    "image/bmp",
    "image/jpg",
    "image/jpeg",
    "image/jfif",
    "image/webp",
    "image/gif",
  ]);

  const toText = (value) => (value === undefined || value === null ? "" : String(value));

  const requireNonPackagedRuntime = (blockName) => {
    if (runtime.isPackaged) {
      alert(
        `To use the Assets ${blockName} block, the creator of the packaged project must uncheck "Remove raw asset data after loading to save RAM" under advanced settings in the packager.`,
      );
      return false;
    }
    return true;
  };

  const readAsDataURL = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  const readAsArrayBuffer = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });

  const bytesToBase64 = (bytes) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };

  const saveBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = toText(filename) || "download";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fetchBlob = async (url) => {
    if (!fetchImpl) throw new Error("fetch is not available");
    const response = await fetchImpl(toText(url));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || ""}`.trim());
    }
    return response.blob();
  };

  const fetchArrayBuffer = async (url) => {
    if (!fetchImpl) throw new Error("fetch is not available");
    const response = await fetchImpl(toText(url));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || ""}`.trim());
    }
    return response.arrayBuffer();
  };

  const splitExtension = (url) => {
    const clean = toText(url).split("?")[0].split("#")[0];
    const dot = clean.lastIndexOf(".");
    return dot < 0 ? "" : clean.slice(dot + 1).toLowerCase();
  };

  const inferImageType = (blob, url) => {
    const type = toText(blob.type).toLowerCase();
    if (type && type !== "application/octet-stream") return type;
    return IMAGE_TYPE_BY_EXTENSION[splitExtension(url)] || type;
  };

  const typeIsBitmap = (type) => BITMAP_TYPES.has(type);

  const soundDataFormat = (blob, url) => {
    const type = toText(blob.type).toLowerCase();
    const extension = splitExtension(url);
    const isWav = type.includes("wav") || type.includes("wave") || extension === "wav";
    return isWav ? storage.DataFormat.WAV : storage.DataFormat.MP3;
  };

  const originalTarget = (util) => {
    const target = util && util.target;
    if (!target) return null;
    if (target.isOriginal) return target;
    return (target.sprite && target.sprite.clones && target.sprite.clones[0]) || target;
  };

  const getTargetFromMenu = (targetName, util) => {
    const name = toText(targetName).trim();
    if (!name || name === "_myself_" || name.toLowerCase() === "myself") {
      return originalTarget(util);
    }
    const direct = runtime.getSpriteTargetByName(name);
    if (direct) return direct;
    const wanted = name.toLowerCase();
    for (const target of runtime.targets) {
      if (!target.isOriginal || target.isStage) continue;
      const spriteName = toText(target.sprite.name || target.getName()).trim();
      if (spriteName.toLowerCase() === wanted) return target;
    }
    return null;
  };

  const getSoundIndexByName = (soundName, util) => {
    const sounds = (util && util.target && util.target.sprite && util.target.sprite.sounds) || [];
    const wanted = toText(soundName).trim();
    let fallback = -1;
    for (let i = 0; i < sounds.length; i += 1) {
      const name = toText(sounds[i].name);
      if (name === wanted) return i;
      if (fallback < 0 && name.toLowerCase() === wanted.toLowerCase()) fallback = i;
    }
    return fallback;
  };

  const getTargetsMenu = () => {
    const out = [];
    const seen = new Set();
    const editing = vm.editingTarget;
    if (editing && !editing.isStage) out.push({ text: "myself", value: "_myself_" });
    for (const target of runtime.targets) {
      if (target.isOriginal && !target.isStage) {
        const name = target.sprite.name || target.getName();
        if (!seen.has(name)) {
          seen.add(name);
          out.push({ text: name, value: name });
        }
      }
    }
    return out.length ? out : [""];
  };

  const exportSpriteBuffer = (targetId) => vm.exportSprite(targetId, "arraybuffer");

  const keepTarget = async (target) => {
    if (!target || target.isStage) return "";
    const name = target.sprite.name || target.getName();
    const buffer = await exportSpriteBuffer(target.id);
    kept.set(name, { name, data: buffer, savedAt: Date.now() });
    return name;
  };

  const addKept = async (name) => {
    const entry = kept.get(toText(name));
    if (!entry) return false;
    await vm.addSprite(entry.data.slice(0));
    return true;
  };

  const addAllKept = async () => {
    for (const entry of Array.from(kept.values())) {
      try {
        await vm.addSprite(entry.data.slice(0));
      } catch (error) {
        console.error(error);
      }
    }
    return true;
  };

  const keepBuffersForMode = async (mode, util) => {
    const choice = toText(mode).toLowerCase();
    const keepThis =
      choice === "this sprite" || choice === "this sprite and kept sprites" || choice === "both";
    const keepStored =
      choice === "kept sprites" || choice === "this sprite and kept sprites" || choice === "both";
    const buffers = [];

    if (keepThis) {
      const target = originalTarget(util);
      if (target && !target.isStage) {
        try {
          buffers.push(await exportSpriteBuffer(target.id));
        } catch (error) {
          console.error(error);
        }
      }
    }

    if (keepStored) {
      for (const entry of kept.values()) buffers.push(entry.data);
    }

    return buffers;
  };

  const loadProjectData = async (data, mode, util) => {
    const buffers = await keepBuffersForMode(mode, util);
    await vm.loadProject(data);
    for (const buffer of buffers) {
      try {
        await vm.addSprite(buffer.slice(0));
      } catch (error) {
        console.error(error);
      }
    }
    return true;
  };

  const loadProjectFromURL = async (url, mode, util) => {
    const data = await fetchArrayBuffer(url);
    return loadProjectData(data, mode, util);
  };

  const replaceTarget = async (target, buffer) => {
    if (!target || target.isStage) return false;
    const oldId = target.id;
    await vm.addSprite(buffer.slice(0));
    try {
      vm.deleteSprite(oldId);
    } catch (error) {
      console.error(error);
    }
    return true;
  };

  const projectDataFromInput = async (input) => {
    const text = toText(input).trim();
    if (!text) throw new Error("empty project data");
    if (/^data:/i.test(text)) return fetchArrayBuffer(text);
    return text;
  };

  const pathCache = new Map();
  const getPath = (value, path) => {
    const raw = toText(path);
    let parts = pathCache.get(raw);
    if (!parts) {
      parts = raw
        .replace(/\[["']?([^\]"']+)["']?\]/g, ".$1")
        .split(".")
        .map((part) => part.trim())
        .filter(Boolean);
      if (pathCache.size > 500) pathCache.clear();
      pathCache.set(raw, parts);
    }
    let current = value;
    for (const part of parts) {
      if (current === undefined || current === null) return "";
      current = current[part];
    }
    if (current === undefined || current === null) return "";
    return typeof current === "object" ? JSON.stringify(current) : current;
  };

  const loadedExtensionIDs = () => {
    const manager = vm.extensionManager;
    if (!manager) return [];
    if (manager._loadedExtensions && typeof manager._loadedExtensions.keys === "function") {
      return Array.from(manager._loadedExtensions.keys());
    }
    if (typeof manager.getExtensionInfos === "function") {
      return manager.getExtensionInfos().map((info) => info.id);
    }
    return [];
  };

  const counts = () => {
    let sprites = 0;
    let costumes = 0;
    let sounds = 0;
    for (const target of runtime.targets) {
      if (!target.isOriginal) continue;
      costumes += target.sprite.costumes.length;
      sounds += target.sprite.sounds.length;
      if (!target.isStage) sprites += 1;
    }
    return {
      sprites,
      costumes,
      sounds,
      targets: runtime.targets.length,
      extensions: loadedExtensionIDs(),
    };
  };
}
