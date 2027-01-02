(function (Scratch) {
  "use strict";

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
})(Scratch);
