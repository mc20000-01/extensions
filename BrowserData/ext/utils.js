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
})(Scratch);
