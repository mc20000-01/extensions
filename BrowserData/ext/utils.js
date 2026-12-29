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

  const mediaMatches = (env, query) =>
    safeCall(() => {
      if (!env || typeof env.matchMedia !== "function") return false;
      const list = env.matchMedia(query);
      return safeBoolean(list && list.matches);
    }, false);

  Scratch.extensions.browserDataUtils = {
    DOWNLOADS_URL,
    safeCall,
    finiteNumber,
    safeString,
    safeBoolean,
    mediaMatches,
  };
})(Scratch);
