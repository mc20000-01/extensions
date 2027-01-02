(function (Scratch) {
  "use strict";

  const DOWNLOADS_URL = "https://marketplace.sdisk.us/@sandisk/browserdata";

    const safeCall = (fn, fallback) => {
      try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
      } catch {
        return fallback;
      }
    };

    const finiteNumber = (value, fallback = 0) => {
      const number = typeof value === "number" ? value : Number(value);
      return Number.isFinite(number) ? number : fallback;
    };

    const safeString = (value, fallback = "") => {
      if (typeof value === "string") return value;
      if (value === undefined || value === null) return fallback;
      try {
        return String(value);
      } catch {
        return fallback;
      }
    };

    const safeBoolean = (value) => value === true;

    const mediaLists = new WeakMap();
    const mediaMatches = (env, query) => {
      if (!env || typeof env.matchMedia !== "function") return false;
      let lists = mediaLists.get(env);
      if (!lists) {
        lists = new Map();
        mediaLists.set(env, lists);
      }
      let list = lists.get(query);
      if (list === undefined) {
        list = safeCall(() => env.matchMedia(query), null);
        lists.set(query, list);
      }
      return safeBoolean(list && list.matches);
    };

    Scratch.extensions.browserDataUtils = {
      DOWNLOADS_URL,
      safeCall,
      finiteNumber,
      safeString,
      safeBoolean,
      mediaMatches,
    };

  {
    const { safeCall, finiteNumber, safeString, safeBoolean, mediaMatches } =
        Scratch.extensions.browserDataUtils;

      const defaults = {
        innerWidth: 0,
        innerHeight: 0,
        outerWidth: 0,
        outerHeight: 0,
        devicePixelRatio: 0,
        visualViewportWidth: 0,
        visualViewportHeight: 0,
        windowAspectRatio: 0,
        screenWidth: 0,
        screenHeight: 0,
        screenAvailWidth: 0,
        screenAvailHeight: 0,
        screenColorDepth: 0,
        screenOrientation: "",
        screenOrientationAngle: 0,
        screenAspectRatio: 0,
        browserName: "",
        browserVersion: "",
        browserEngine: "",
        osName: "",
        osVersion: "",
        deviceType: "",
        language: "",
        languages: "",
        platform: "",
        userAgent: "",
        hardwareConcurrency: 0,
        deviceMemory: 0,
        maxTouchPoints: 0,
        onLine: false,
        effectiveType: "",
        downlink: 0,
        rtt: 0,
        saveData: false,
        darkMode: false,
        reducedMotion: false,
        pointerCoarse: false,
        pointerFine: false,
        touch: false,
        timeZone: "",
        performanceNow: 0,
        visibilityState: "",
        hidden: false,
        fullscreen: false,
        batteryLevel: 0,
        batteryCharging: false,
        batteryChargingTime: 0,
        batteryDischargingTime: 0,
      };

      const windowsVersion = (version) =>
        ({
          "5.1": "XP",
          "6.0": "Vista",
          "6.1": "7",
          "6.2": "8",
          "6.3": "8.1",
          "10.0": "10/11",
        })[version] || version;

      const detectUserAgent = (rawUa, platform, uaData, maxTouchPoints) => {
        const ua = rawUa || "";
        const hint = uaData ? safeString(safeCall(() => uaData.platform, ""), "") : "";
        if (!ua && !platform && !hint) {
          return {
            browserName: "",
            browserVersion: "",
            browserEngine: "",
            osName: "",
            osVersion: "",
            deviceType: "",
          };
        }

        let browserName = "Unknown";
        let browserVersion = "";
        let browserEngine = "Unknown";
        let osName = "Unknown";
        let osVersion = "";
        let deviceType = "unknown";
        let match;

        if (/Windows Phone/i.test(ua)) {
          osName = "Windows Phone";
          match = /Windows Phone(?: OS)? ([\d.]+)/i.exec(ua);
          osVersion = match ? match[1] : "";
          deviceType = "mobile";
        } else if ((match = /Android\s+([\d.]+)/i.exec(ua))) {
          osName = "Android";
          osVersion = match[1];
          deviceType = /Mobile/i.test(ua) ? "mobile" : "tablet";
        } else if ((match = /(iPhone|iPad|iPod).*?OS ([\d_]+)/i.exec(ua))) {
          const device = match[1];
          osName = /iPad/i.test(device) ? "iPadOS" : "iOS";
          osVersion = match[2].replace(/_/g, ".");
          deviceType = /iPad/i.test(device) ? "tablet" : "mobile";
        } else if (platform === "MacIntel" && maxTouchPoints > 1) {
          osName = "iPadOS";
          deviceType = "tablet";
        } else if (/CrOS/i.test(ua)) {
          osName = "ChromeOS";
          match = /CrOS \w+ ([\d.]+)/i.exec(ua);
          osVersion = match ? match[1] : "";
          deviceType = "desktop";
        } else if ((match = /Mac OS X ([\d_.]+)/i.exec(ua))) {
          osName = "macOS";
          osVersion = match[1].replace(/_/g, ".");
          deviceType = "desktop";
        } else if ((match = /Windows NT ([\d.]+)/i.exec(ua))) {
          osName = "Windows";
          osVersion = windowsVersion(match[1]);
          deviceType = "desktop";
        } else if (/Windows/i.test(ua)) {
          osName = "Windows";
          deviceType = "desktop";
        } else if (/Linux/i.test(ua) || /X11/i.test(ua)) {
          osName = "Linux";
          match = /Linux ([\d.]+)/i.exec(ua);
          osVersion = match ? match[1] : "";
          deviceType = "desktop";
        } else if (platform === "Win32") {
          osName = "Windows";
          deviceType = "desktop";
        } else if (/Mac/i.test(platform || "")) {
          osName = "macOS";
          deviceType = "desktop";
        } else if (/CrOS/i.test(platform || "")) {
          osName = "ChromeOS";
          deviceType = "desktop";
        } else if (/Linux/i.test(platform || "")) {
          osName = "Linux";
          deviceType = "desktop";
        } else if (/Android/i.test(platform || "")) {
          osName = "Android";
          deviceType = "mobile";
        } else if (/iPhone|iPad|iPod/i.test(platform || "")) {
          osName = /iPad|iPod/i.test(platform || "") ? "iPadOS" : "iOS";
          deviceType = /iPad/i.test(platform || "") ? "tablet" : "mobile";
        } else if (hint) {
          if (/Windows/i.test(hint)) osName = "Windows";
          else if (/mac/i.test(hint)) osName = "macOS";
          else if (/android/i.test(hint)) osName = "Android";
          else if (/chrome os|cros/i.test(hint)) osName = "ChromeOS";
          else if (/linux/i.test(hint)) osName = "Linux";
          else if (/ios/i.test(hint)) osName = "iOS";
        }

        if (/SmartTV|Smart-TV|Tizen|Web0S|webOS|AppleTV|GoogleTV|HbbTV|BRAVIA|AFT[BM]/i.test(ua)) {
          deviceType = "tv";
        } else if (/PlayStation|Xbox|Nintendo/i.test(ua)) {
          deviceType = "console";
        } else if (/Tablet|PlayBook|Silk/i.test(ua) && deviceType !== "desktop") {
          deviceType = "tablet";
        } else if (uaData && uaData.mobile === true && deviceType === "desktop") {
          deviceType = "mobile";
        }
        if (deviceType === "unknown" && (uaData || ua.trim())) {
          if (uaData && uaData.mobile === true) deviceType = "mobile";
          else if (uaData && uaData.mobile === false) deviceType = "desktop";
          else if (/Mobi|Mobile|iPhone|iPod|Windows Phone|IEMobile|Opera Mini/i.test(ua)) {
            deviceType = "mobile";
          } else if (ua.trim()) deviceType = "desktop";
        }

        if ((match = /Edg(?:e|A|iOS)?\/([\d.]+)/i.exec(ua))) {
          browserName = "Edge";
          browserVersion = match[1];
        } else if ((match = /OPR\/([\d.]+)/i.exec(ua)) || (match = /Opera[ /]([\d.]+)/i.exec(ua))) {
          browserName = "Opera";
          browserVersion = match[1];
        } else if ((match = /SamsungBrowser\/([\d.]+)/i.exec(ua))) {
          browserName = "Samsung Internet";
          browserVersion = match[1];
        } else if ((match = /(?:Chrome|CriOS)\/([\d.]+)/i.exec(ua))) {
          browserName = "Chrome";
          browserVersion = match[1];
        } else if ((match = /(?:Firefox|FxiOS)\/([\d.]+)/i.exec(ua))) {
          browserName = "Firefox";
          browserVersion = match[1];
        } else if ((match = /Version\/([\d.]+).*Safari\//i.exec(ua))) {
          browserName = "Safari";
          browserVersion = match[1];
        } else if ((match = /(?:MSIE |rv:)([\d.]+).*Trident\//i.exec(ua))) {
          browserName = "Internet Explorer";
          browserVersion = match[1];
        } else if (uaData) {
          const brands = safeCall(() => uaData.brands, null);
          if (Array.isArray(brands)) {
            const brand = brands.find(
              (item) =>
                item &&
                typeof item.brand === "string" &&
                item.brand.trim() &&
                !/not.?a.?brand|chromium/i.test(item.brand),
            );
            if (brand) {
              browserName = brand.brand;
              browserVersion = safeString(brand.version, "");
            }
          }
        }

        if (/Trident\/|MSIE /i.test(ua)) {
          browserEngine = "Trident";
        } else if (/Gecko\/\d/i.test(ua) && /Firefox\/|FxiOS\//i.test(ua)) {
          browserEngine = "Gecko";
        } else if (/AppleWebKit\//i.test(ua)) {
          const iosLike = /iPhone|iPad|iPod/i.test(ua);
          const blinkLike =
            /(?:Chrome|Chromium|Edg|OPR|SamsungBrowser)\//i.test(ua) && !iosLike;
          browserEngine = blinkLike ? "Blink" : "WebKit";
        }

        return {
          browserName,
          browserVersion,
          browserEngine,
          osName,
          osVersion,
          deviceType,
        };
      };

      let timeZoneCache = null;
      const batteryPromises = new WeakMap();

      const readSync = (env) => {
        const root = env || {};
        const nav = safeCall(() => root.navigator, null);
        const scr = safeCall(() => root.screen, null);
        const doc = safeCall(() => root.document, null);
        const perf = safeCall(() => root.performance, null);
        const viewport = safeCall(() => root.visualViewport, null);
        const connection = nav
          ? safeCall(() => nav.connection || nav.mozConnection || nav.webkitConnection, null)
          : null;
        const intl = safeCall(() => root.Intl, null) || (typeof Intl !== "undefined" ? Intl : null);
        if (timeZoneCache === null && intl) {
          timeZoneCache = safeCall(
            () => safeString(new intl.DateTimeFormat().resolvedOptions().timeZone, ""),
            "",
          );
        }
        const languagesRaw = nav ? safeCall(() => nav.languages, null) : null;
        const languages = Array.isArray(languagesRaw)
          ? languagesRaw.map((item) => safeString(item, "")).join(", ")
          : safeString(languagesRaw, "");
        const maxTouchPoints = nav ? finiteNumber(safeCall(() => nav.maxTouchPoints, 0), 0) : 0;
        const pointerCoarse = mediaMatches(root, "(pointer: coarse)");
        const pointerFine = mediaMatches(root, "(pointer: fine)");
        const timeZone = timeZoneCache || "";
        const orientation = safeCall(
          () => safeString(scr && scr.orientation && scr.orientation.type, ""),
          "",
        );
        const orientationAngle = safeCall(
          () => finiteNumber(scr && scr.orientation && scr.orientation.angle, 0),
          0,
        );
        const now = perf ? safeCall(() => finiteNumber(perf.now(), 0), 0) : 0;
        const fullscreen = doc
          ? safeCall(
              () => doc.fullscreenElement !== null && doc.fullscreenElement !== undefined,
              false,
            )
          : false;
        const innerWidth = finiteNumber(safeCall(() => root.innerWidth, 0), 0);
        const innerHeight = finiteNumber(safeCall(() => root.innerHeight, 0), 0);
        const screenWidth = finiteNumber(safeCall(() => scr && scr.width, 0), 0);
        const screenHeight = finiteNumber(safeCall(() => scr && scr.height, 0), 0);
        const platform = nav ? safeString(safeCall(() => nav.platform, ""), "") : "";
        const userAgent = nav ? safeString(safeCall(() => nav.userAgent, ""), "") : "";
        const uaData = nav ? safeCall(() => nav.userAgentData || null, null) : null;
        const detected = detectUserAgent(userAgent, platform, uaData, maxTouchPoints);

        return {
          innerWidth,
          innerHeight,
          outerWidth: finiteNumber(safeCall(() => root.outerWidth, 0), 0),
          outerHeight: finiteNumber(safeCall(() => root.outerHeight, 0), 0),
          devicePixelRatio: finiteNumber(safeCall(() => root.devicePixelRatio, 0), 0),
          visualViewportWidth: finiteNumber(safeCall(() => viewport && viewport.width, 0), 0),
          visualViewportHeight: finiteNumber(safeCall(() => viewport && viewport.height, 0), 0),
          windowAspectRatio: innerHeight > 0 ? Number((innerWidth / innerHeight).toFixed(4)) : 0,
          screenWidth,
          screenHeight,
          screenAvailWidth: finiteNumber(safeCall(() => scr && scr.availWidth, 0), 0),
          screenAvailHeight: finiteNumber(safeCall(() => scr && scr.availHeight, 0), 0),
          screenColorDepth: finiteNumber(safeCall(() => scr && scr.colorDepth, 0), 0),
          screenOrientation: orientation,
          screenOrientationAngle: orientationAngle,
          screenAspectRatio: screenHeight > 0 ? Number((screenWidth / screenHeight).toFixed(4)) : 0,
          browserName: detected.browserName,
          browserVersion: detected.browserVersion,
          browserEngine: detected.browserEngine,
          osName: detected.osName,
          osVersion: detected.osVersion,
          deviceType: detected.deviceType,
          language: nav ? safeString(safeCall(() => nav.language, ""), "") : "",
          languages,
          platform,
          userAgent,
          hardwareConcurrency: nav
            ? finiteNumber(safeCall(() => nav.hardwareConcurrency, 0), 0)
            : 0,
          deviceMemory: nav ? finiteNumber(safeCall(() => nav.deviceMemory, 0), 0) : 0,
          maxTouchPoints,
          onLine: nav ? safeCall(() => safeBoolean(nav.onLine), false) : false,
          effectiveType: connection
            ? safeString(safeCall(() => connection.effectiveType, ""), "")
            : "",
          downlink: connection ? finiteNumber(safeCall(() => connection.downlink, 0), 0) : 0,
          rtt: connection ? finiteNumber(safeCall(() => connection.rtt, 0), 0) : 0,
          saveData: connection ? safeCall(() => safeBoolean(connection.saveData), false) : false,
          darkMode: mediaMatches(root, "(prefers-color-scheme: dark)"),
          reducedMotion: mediaMatches(root, "(prefers-reduced-motion: reduce)"),
          pointerCoarse,
          pointerFine,
          touch: pointerCoarse || maxTouchPoints > 0,
          timeZone,
          performanceNow: now,
          visibilityState: doc ? safeString(safeCall(() => doc.visibilityState, ""), "") : "",
          hidden: doc ? safeCall(() => safeBoolean(doc.hidden), false) : false,
          fullscreen,
        };
      };

      const readBattery = (env) => {
        const fallback = {
          batteryLevel: 0,
          batteryCharging: false,
          batteryChargingTime: 0,
          batteryDischargingTime: 0,
        };
        const nav = env ? safeCall(() => env.navigator, null) : null;
        if (!nav) return Promise.resolve({ ...fallback });
        const getBattery = safeCall(() => nav.getBattery, null);
        if (typeof getBattery !== "function") return Promise.resolve({ ...fallback });
        let pending = batteryPromises.get(nav);
        if (!pending) {
          pending = safeCall(() => getBattery.call(nav), null);
          if (!pending || typeof pending.then !== "function") {
            return Promise.resolve({ ...fallback });
          }
          pending = Promise.resolve(pending);
          batteryPromises.set(nav, pending);
        }

        return Promise.resolve(pending)
          .then((battery) => {
            if (!battery) return { ...fallback };
            return {
              batteryLevel: Math.min(
                1,
                Math.max(0, finiteNumber(safeCall(() => battery.level, 0), 0)),
              ),
              batteryCharging: safeCall(() => safeBoolean(battery.charging), false),
              batteryChargingTime: finiteNumber(safeCall(() => battery.chargingTime, 0), 0),
              batteryDischargingTime: finiteNumber(
                safeCall(() => battery.dischargingTime, 0),
                0,
              ),
            };
          })
          .catch(() => ({ ...fallback }));
      };

      Scratch.extensions.browserDataCore = { defaults, readSync, readBattery };
  }

  {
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
  }
})(Scratch);
