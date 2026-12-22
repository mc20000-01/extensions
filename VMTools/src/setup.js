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
    if (window.TurboWarp || ua.includes("turbowarp")) return "turbowarp";
    if (window.PenguinMod || ua.includes("penguinmod")) return "penguinmod";
    if (window.MetaWarp || ua.includes("metawarp")) return "metawarp";
    if (window.Phosphor || ua.includes("phosphor")) return "phosphor";
    if (window.Forkphorus || ua.includes("forkphorus")) return "forkphorus";
    return "scratch3";
  };

  const currentMod = detectMod();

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
    vmVersion: () => Scratch.version || "unknown",
    targetCount: (_, util) => util.target.runtime.targets.length,
    cloneCount: (_, util) => util.target.runtime.targets.filter(t => t.isClone).length,
  };

  // Capture frame from canvas/renderer
  const captureCanvas = (format = "png", quality = 0.92) => {
    const canvas = vm.renderer?.canvas || document.querySelector("canvas");
    if (!canvas) return null;

    if (format === "json") {
      const ctx = canvas.getContext("2d");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return {
        width: canvas.width,
        height: canvas.height,
        data: Array.from(data.data),
      };
    }

    const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`;
    return canvas.toDataURL(mime, quality);
  };

  const normalizeMod = (mod) => {
    const key = String(mod ?? "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "")
      .replace("mod", "");
    if (key === "scratch" || key === "scratch3" || key === "scratch30") return "scratch3";
    return key;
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

  // Export for blocks
  window.__VM_TOOLS__ = {
    vm,
    rt,
    currentMod,
    modRestrictions,
    normalizeMod,
    restrictionsFor,
    findTarget,
    toReportValue,
    fractureReporters,
    captureCanvas,
    recordedFrames: () => recordedFrames,
    setRecorder: (r) => {
      if (recorder && recorder !== r) clearInterval(recorder);
      recorder = r;
    },
    getRecorder: () => recorder,
  };
}