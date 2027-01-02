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
    "aspectRatio",
  ];
  const windowKeys = {
    aspectRatio: "windowAspectRatio",
  };
  const screenItems = [
    "width",
    "height",
    "availWidth",
    "availHeight",
    "colorDepth",
    "aspectRatio",
    "orientationAngle",
  ];
  const screenKeys = {
    width: "screenWidth",
    height: "screenHeight",
    availWidth: "screenAvailWidth",
    availHeight: "screenAvailHeight",
    colorDepth: "screenColorDepth",
    aspectRatio: "screenAspectRatio",
    orientationAngle: "screenOrientationAngle",
  };
  const browserItems = ["name", "version", "engine"];
  const browserKeys = {
    name: "browserName",
    version: "browserVersion",
    engine: "browserEngine",
  };
  const osItems = ["name", "version"];
  const osKeys = {
    name: "osName",
    version: "osVersion",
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
        menuIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjgiIGhlaWdodD0iMTI4IiB2aWV3Qm94PSIwIDAgMTI4IDEyOCI+CiAgPGRlZnM+PGNsaXBQYXRoIGlkPSJyIj48cmVjdCB3aWR0aD0iMTI4IiBoZWlnaHQ9IjEyOCIgcng9IjI4Ii8+PC9jbGlwUGF0aD48L2RlZnM+CiAgPGcgY2xpcC1wYXRoPSJ1cmwoI3IpIj4KICAgIDxyZWN0IHdpZHRoPSIxMjgiIGhlaWdodD0iMTI4IiBmaWxsPSIjODY2MWMxIi8+CiAgICA8ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyOCwyOCkgc2NhbGUoMykiIHN0cm9rZT0iI2ZmZmZmZiIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjE2IiB4PSIyIiB5PSI0IiByeD0iMiIgLz4KICA8cGF0aCBkPSJNMTAgNHY0IiAvPgogIDxwYXRoIGQ9Ik0yIDhoMjAiIC8+CiAgPHBhdGggZD0iTTYgNHY0IiAvPjwvZz48cmVjdCB4PSI4MiIgeT0iODIiIHdpZHRoPSI0MiIgaGVpZ2h0PSI0MiIgcng9IjEwIiBmaWxsPSIjODY2MWMxIiAvPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDg2LDg2KSBzY2FsZSgxLjQxNjY2NjY2NjY2NjY2NjcpIiBzdHJva2U9IiNmZmZmZmYiIGZpbGw9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMjIgMTJoLTIuNDhhMiAyIDAgMCAwLTEuOTMgMS40NmwtMi4zNSA4LjM2YS4yNS4yNSAwIDAgMS0uNDggMEw5LjI0IDIuMThhLjI1LjI1IDAgMCAwLS40OCAwbC0yLjM1IDguMzZBMiAyIDAgMCAxIDQuNDkgMTJIMiIgLz48L2c+CiAgPC9nPgo8L3N2Zz4K",
        menus: {
          windowMetrics: { acceptReporters: true, items: windowMetrics },
          screenMetrics: { acceptReporters: true, items: screenItems },
          navigatorText: { acceptReporters: true, items: navigatorTextItems },
          navigatorNumber: { acceptReporters: true, items: navigatorNumberItems },
          connectionNumbers: { acceptReporters: true, items: connectionItems },
          batteryNumbers: { acceptReporters: true, items: batteryItems },
          browserProperties: { acceptReporters: true, items: browserItems },
          osProperties: { acceptReporters: true, items: osItems },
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
          { blockType: Scratch.BlockType.LABEL, text: "Browser & OS" },
          {
            opcode: "browserInfo",
            blockType: Scratch.BlockType.REPORTER,
            text: "browser [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "browserProperties",
                defaultValue: "name",
              },
            },
          },
          {
            opcode: "osInfo",
            blockType: Scratch.BlockType.REPORTER,
            text: "operating system [PROPERTY]",
            arguments: {
              PROPERTY: {
                type: Scratch.ArgumentType.STRING,
                menu: "osProperties",
                defaultValue: "name",
              },
            },
          },
          {
            opcode: "deviceType",
            blockType: Scratch.BlockType.REPORTER,
            text: "device type",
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
      const key = pick(args && args.METRIC, windowMetrics);
      return numeric(windowKeys[key] || key);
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

    browserInfo(args) {
      return text(browserKeys[pick(args && args.PROPERTY, browserItems)]);
    }

    osInfo(args) {
      return text(osKeys[pick(args && args.PROPERTY, osItems)]);
    }

    deviceType() {
      return text("deviceType");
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
