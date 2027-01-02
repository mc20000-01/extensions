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
    screenWidth: 0,
    screenHeight: 0,
    screenAvailWidth: 0,
    screenAvailHeight: 0,
    screenColorDepth: 0,
    screenOrientation: "",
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
    const now = perf ? safeCall(() => finiteNumber(perf.now(), 0), 0) : 0;
    const fullscreen = doc
      ? safeCall(
          () => doc.fullscreenElement !== null && doc.fullscreenElement !== undefined,
          false,
        )
      : false;

    return {
      innerWidth: finiteNumber(safeCall(() => root.innerWidth, 0), 0),
      innerHeight: finiteNumber(safeCall(() => root.innerHeight, 0), 0),
      outerWidth: finiteNumber(safeCall(() => root.outerWidth, 0), 0),
      outerHeight: finiteNumber(safeCall(() => root.outerHeight, 0), 0),
      devicePixelRatio: finiteNumber(safeCall(() => root.devicePixelRatio, 0), 0),
      visualViewportWidth: finiteNumber(safeCall(() => viewport && viewport.width, 0), 0),
      visualViewportHeight: finiteNumber(safeCall(() => viewport && viewport.height, 0), 0),
      screenWidth: finiteNumber(safeCall(() => scr && scr.width, 0), 0),
      screenHeight: finiteNumber(safeCall(() => scr && scr.height, 0), 0),
      screenAvailWidth: finiteNumber(safeCall(() => scr && scr.availWidth, 0), 0),
      screenAvailHeight: finiteNumber(safeCall(() => scr && scr.availHeight, 0), 0),
      screenColorDepth: finiteNumber(safeCall(() => scr && scr.colorDepth, 0), 0),
      screenOrientation: orientation,
      language: nav ? safeString(safeCall(() => nav.language, ""), "") : "",
      languages,
      platform: nav ? safeString(safeCall(() => nav.platform, ""), "") : "",
      userAgent: nav ? safeString(safeCall(() => nav.userAgent, ""), "") : "",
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
