(function (Scratch) {
  "use strict";

  const extensions = Scratch.extensions;
  if (!extensions || typeof extensions.register !== "function") return;

  const core = extensions.browserDataCore;
  if (!core) {
    console.error("browser data: load ext/utils.js and ext/data.js before ext/index.js");
    return;
  }

  const { defaults, readSync, readBattery } = core;
  const { DOWNLOADS_URL } = extensions.browserDataUtils;
  const windowMetrics = [
    "innerWidth",
    "innerHeight",
    "outerWidth",
    "outerHeight",
    "devicePixelRatio",
    "visualViewportWidth",
    "visualViewportHeight",
  ];
  const screenItems = ["width", "height", "availWidth", "availHeight", "colorDepth"];
  const screenKeys = {
    width: "screenWidth",
    height: "screenHeight",
    availWidth: "screenAvailWidth",
    availHeight: "screenAvailHeight",
    colorDepth: "screenColorDepth",
  };
  const navigatorTextItems = ["language", "languages", "platform", "userAgent"];
  const navigatorNumberItems = ["hardwareConcurrency", "deviceMemory", "maxTouchPoints"];
  const connectionItems = ["downlink", "rtt"];
  const batteryItems = ["level", "chargingTime", "dischargingTime"];
  const downloadsVariants = ["unifile", "multi-file"];
  const batteryKeys = {
    level: "batteryLevel",
    chargingTime: "batteryChargingTime",
    dischargingTime: "batteryDischargingTime",
  };

  const pick = (value, allowed) =>
    typeof value === "string" && allowed.includes(value) ? value : allowed[0];

  const runOpenDownloads = (variant) => {
    const selected = pick(variant, downloadsVariants);
    const query = selected === "multi-file" ? "multifile" : "unifile";
    try {
      if (typeof globalThis.open === "function") {
        globalThis.open(DOWNLOADS_URL + "?variant=" + query, "_blank", "noopener");
      }
    } catch {}
  };

  const isLive = () => Boolean(extensions.unsandboxed);
  let snapshot = null;

  const readLive = () => {
    if (!isLive()) return { ...defaults };
    try {
      return { ...defaults, ...readSync(globalThis) };
    } catch {
      return { ...defaults };
    }
  };

  const valueOf = (key) => {
    if (snapshot) return snapshot[key] === undefined ? defaults[key] : snapshot[key];
    const values = readLive();
    return values[key] === undefined ? defaults[key] : values[key];
  };

  const numeric = (key) => {
    const value = valueOf(key);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };

  const text = (key) => {
    const value = valueOf(key);
    return typeof value === "string" ? value : "";
  };

  const flag = (key) => valueOf(key) === true;

  const batteryValue = (key) => {
    if (snapshot) {
      const cached = snapshot[key];
      return typeof cached === "number" && Number.isFinite(cached) ? cached : 0;
    }
    if (!isLive()) return 0;
    try {
      return readBattery(globalThis)
        .then((battery) =>
          typeof battery[key] === "number" && Number.isFinite(battery[key])
            ? battery[key]
            : 0,
        )
        .catch(() => 0);
    } catch {
      return 0;
    }
  };

  const batteryCharging = () => {
    if (snapshot) return snapshot.batteryCharging === true;
    if (!isLive()) return false;
    try {
      return readBattery(globalThis)
        .then((battery) => battery.batteryCharging === true)
        .catch(() => false);
    } catch {
      return false;
    }
  };

  const refresh = () => {
    const syncValues = readLive();
    if (!isLive()) {
      snapshot = { ...defaults, ...syncValues };
      return;
    }
    try {
      return readBattery(globalThis)
        .then((battery) => {
          snapshot = { ...defaults, ...syncValues, ...battery };
        })
        .catch(() => {
          snapshot = { ...defaults, ...syncValues };
        });
    } catch {
      snapshot = { ...defaults, ...syncValues };
    }
  };

  class BrowserDataExtension {
    getInfo() {
      return {
        id: "browserData",
        name: "browser data",
        color1: "#8661c1",
        color2: "#a27cc4",
        color3: "#efbcd5",
        menus: {
          windowMetrics: { acceptReporters: true, items: windowMetrics },
          screenMetrics: { acceptReporters: true, items: screenItems },
          navigatorText: { acceptReporters: true, items: navigatorTextItems },
          navigatorNumber: { acceptReporters: true, items: navigatorNumberItems },
          connectionNumbers: { acceptReporters: true, items: connectionItems },
          batteryNumbers: { acceptReporters: true, items: batteryItems },
          downloadsVariants: { acceptReporters: true, items: downloadsVariants },
        },
        blocks: [
          { blockType: Scratch.BlockType.LABEL, text: "Window" },
          {
            opcode: "windowMetric",
            blockType: Scratch.BlockType.REPORTER,
            text: "window [METRIC]",
            arguments: {
              METRIC: {
                type: Scratch.ArgumentType.STRING,
                menu: "windowMetrics",
                defaultValue: "innerWidth",
              },
            },
          },
          {
            opcode: "screenMetric",
            blockType: Scratch.BlockType.REPORTER,
            text: "screen [METRIC]",
            arguments: {
              METRIC: {
                type: Scratch.ArgumentType.STRING,
                menu: "screenMetrics",
                defaultValue: "width",
              },
            },
          },
          {
            opcode: "screenOrientation",
            blockType: Scratch.BlockType.REPORTER,
            text: "screen orientation type",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Navigator" },
          {
            opcode: "navigatorText",
            blockType: Scratch.BlockType.REPORTER,
            text: "navigator [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "navigatorText",
                defaultValue: "language",
              },
            },
          },
          {
            opcode: "navigatorNumber",
            blockType: Scratch.BlockType.REPORTER,
            text: "navigator [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "navigatorNumber",
                defaultValue: "hardwareConcurrency",
              },
            },
          },
          {
            opcode: "isOnline",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "online?",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Connection" },
          {
            opcode: "connectionEffectiveType",
            blockType: Scratch.BlockType.REPORTER,
            text: "connection effective type",
          },
          {
            opcode: "connectionNumber",
            blockType: Scratch.BlockType.REPORTER,
            text: "connection [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "connectionNumbers",
                defaultValue: "downlink",
              },
            },
          },
          {
            opcode: "isSaveData",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "save data?",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Media queries" },
          {
            opcode: "isDarkMode",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "dark mode?",
          },
          {
            opcode: "isReducedMotion",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "reduced motion?",
          },
          {
            opcode: "isTouch",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "touch?",
          },
          {
            opcode: "isCoarsePointer",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "coarse pointer?",
          },
          {
            opcode: "isFinePointer",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "fine pointer?",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Time and page" },
          {
            opcode: "timeZone",
            blockType: Scratch.BlockType.REPORTER,
            text: "time zone",
          },
          {
            opcode: "performanceNow",
            blockType: Scratch.BlockType.REPORTER,
            text: "performance.now (ms)",
          },
          {
            opcode: "visibilityState",
            blockType: Scratch.BlockType.REPORTER,
            text: "visibility state",
          },
          {
            opcode: "isHidden",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "page hidden?",
          },
          {
            opcode: "isFullscreen",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "fullscreen?",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Battery" },
          {
            opcode: "batteryNumber",
            blockType: Scratch.BlockType.REPORTER,
            text: "battery [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "batteryNumbers",
                defaultValue: "level",
              },
            },
          },
          {
            opcode: "isBatteryCharging",
            blockType: Scratch.BlockType.BOOLEAN,
            text: "battery charging?",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Cache" },
          {
            opcode: "refreshBrowserData",
            blockType: Scratch.BlockType.COMMAND,
            text: "refresh browser data",
          },
          { blockType: Scratch.BlockType.LABEL, text: "Downloads" },
          {
            opcode: "openDownloadsPage",
            blockType: Scratch.BlockType.COMMAND,
            text: "open downloads page [VARIANT]",
            arguments: {
              VARIANT: {
                type: Scratch.ArgumentType.STRING,
                menu: "downloadsVariants",
                defaultValue: "unifile",
              },
            },
          },
        ],
      };
    }

    windowMetric(args) {
      return numeric(pick(args && args.METRIC, windowMetrics));
    }

    screenMetric(args) {
      return numeric(screenKeys[pick(args && args.METRIC, screenItems)]);
    }

    screenOrientation() {
      return text("screenOrientation");
    }

    navigatorText(args) {
      return text(pick(args && args.PROPERTY, navigatorTextItems));
    }

    navigatorNumber(args) {
      return numeric(pick(args && args.PROPERTY, navigatorNumberItems));
    }

    isOnline() {
      return flag("onLine");
    }

    connectionEffectiveType() {
      return text("effectiveType");
    }

    connectionNumber(args) {
      return numeric(pick(args && args.PROPERTY, connectionItems));
    }

    isSaveData() {
      return flag("saveData");
    }

    isDarkMode() {
      return flag("darkMode");
    }

    isReducedMotion() {
      return flag("reducedMotion");
    }

    isTouch() {
      return flag("touch");
    }

    isCoarsePointer() {
      return flag("pointerCoarse");
    }

    isFinePointer() {
      return flag("pointerFine");
    }

    timeZone() {
      return text("timeZone");
    }

    performanceNow() {
      return numeric("performanceNow");
    }

    visibilityState() {
      return text("visibilityState");
    }

    isHidden() {
      return flag("hidden");
    }

    isFullscreen() {
      return flag("fullscreen");
    }

    batteryNumber(args) {
      return batteryValue(batteryKeys[pick(args && args.PROPERTY, batteryItems)]);
    }

    isBatteryCharging() {
      return batteryCharging();
    }

    refreshBrowserData() {
      return refresh();
    }

    openDownloadsPage(args) {
      runOpenDownloads(args && args.VARIANT);
    }
  }

  extensions.register(new BrowserDataExtension());
})(Scratch);
