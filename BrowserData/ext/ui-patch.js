(function (global) {
  "use strict";

  const DEFAULT_REPO_URL = "https://github.com/mc20000-01/extensions";
  const REPO_LINK_SELECTOR = "a[data-mistsite-repo-link]";
  const REPO_LINK_CLASS = "btn primary mistsite-repo-link";
  const REPO_LINK_TEXT = "Get repository & extension";
  const scriptElement = typeof document !== "undefined" ? document.currentScript : null;

  function safeUrl(value, fallback) {
    if (typeof value !== "string" || !value.trim()) return fallback;
    try {
      const url = new URL(value.trim(), global.location ? global.location.href : "https://example.invalid/");
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch (_) {
      // Ignore invalid URLs and keep the fallback.
    }
    return fallback;
  }

  function getRepoUrl(doc) {
    const fallback = DEFAULT_REPO_URL;
    const fromQuery = (() => {
      try {
        return new URLSearchParams(global.location.search).get("repo");
      } catch (_) {
        return null;
      }
    })();
    const meta = doc && doc.querySelector ? doc.querySelector('meta[name="mistsite-repo-url"]') : null;
    const candidates = [
      scriptElement && scriptElement.dataset ? scriptElement.dataset.repoUrl : null,
      global.BROWSERDATA_REPO_URL,
      global.MISTSITE_REPO_URL,
      meta ? meta.getAttribute("content") : null,
      fromQuery,
    ];
    for (const candidate of candidates) {
      const url = safeUrl(candidate, null);
      if (url) return url;
    }
    return fallback;
  }

  function isExtensionPage(doc) {
    if (!doc || !doc.documentElement) return false;
    const meta = doc.querySelector('meta[name="mistsite-extension-page"]');
    if (meta && /^true$/i.test(meta.getAttribute("content") || "")) return true;
    if (doc.documentElement.dataset && doc.documentElement.dataset.extensionPage === "true") return true;
    if (doc.body && doc.body.dataset && doc.body.dataset.extensionPage === "true") return true;
    const title = String(doc.title || "");
    if (/\bextension(s)?\b/i.test(title)) return true;
    try {
      const pathName = new URL(global.location.href).pathname;
      if (/\/(?:BrowserData|extensions?)(?:\/|$)/i.test(pathName)) return true;
    } catch (_) {
      // Ignore location errors.
    }
    if (doc.querySelector("[data-extension], [data-extension-page]")) return true;
    return !!doc.querySelector("#downloadSingle, #downloadMulti, #downloadsPage");
  }

  function isInteractive(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    const role = String(el.getAttribute && el.getAttribute("role") || "").toLowerCase();
    return tag === "a" || tag === "button" || role === "button" || (tag === "input" && /^(button|submit)$/i.test(el.type || ""));
  }

  function looksLikeDownloadControl(el) {
    if (!isInteractive(el)) return false;
    if (el.matches && el.matches(REPO_LINK_SELECTOR)) return false;
    if (el.matches && el.matches("a[download], [data-download], #downloadSingle, #downloadMulti, #downloadsPage")) return true;
    const href = el.getAttribute ? el.getAttribute("href") || "" : "";
    if (href && /(?:\/download(?:\/|$|\?)|\/versions\/latest\/download|[?&]download=|browserdata-\d+\.\d+\.\d+\.js(?:[?#]|$))/i.test(href)) return true;
    const label = String(
      el.textContent || (el.tagName.toLowerCase() === "input" ? el.value : "") || "",
    ).replace(/\s+/g, " ").trim();
    return /\bdownload(s)?\b/i.test(label) || /^get from downloads page$/i.test(label);
  }

  function createRepoLink(doc, repoUrl) {
    const link = doc.createElement("a");
    link.href = repoUrl;
    link.className = REPO_LINK_CLASS;
    link.dataset.mistsiteRepoLink = "true";
    link.id = "mistsiteRepoLink";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = REPO_LINK_TEXT;
    link.setAttribute("aria-label", "Get repository and extension");
    return link;
  }

  function updateExistingLinks(doc, repoUrl) {
    const existing = doc.querySelectorAll(REPO_LINK_SELECTOR);
    existing.forEach((link) => {
      if (link.tagName && link.tagName.toLowerCase() === "a") {
        link.href = repoUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        if (!link.textContent || !link.textContent.trim()) link.textContent = REPO_LINK_TEXT;
      }
    });
    return existing.length;
  }

  function insertRepoLink(doc, repoUrl) {
    if (!doc.body) return null;
    if (doc.querySelector(REPO_LINK_SELECTOR)) return doc.querySelector(REPO_LINK_SELECTOR);
    const link = createRepoLink(doc, repoUrl);
    const actions = doc.querySelector(".actions, .table-actions");
    if (actions) {
      actions.appendChild(link);
      return link;
    }
    const card = doc.querySelector("article, .card, main");
    if (card) {
      const holder = doc.createElement("p");
      holder.appendChild(link);
      card.appendChild(holder);
      return link;
    }
    doc.body.appendChild(link);
    return link;
  }

  function replaceDownloadControls(doc, repoUrl) {
    if (!doc) return { replaced: 0, added: false, repoUrl };
    const targetUrl = safeUrl(repoUrl, DEFAULT_REPO_URL);
    updateExistingLinks(doc, targetUrl);
    let replaced = 0;
    const handledContainers = new WeakSet();
    const candidates = Array.from(
      doc.querySelectorAll("a, button, [role='button'], input[type='button'], input[type='submit']"),
    ).filter(looksLikeDownloadControl);

    for (const candidate of candidates) {
      if (!candidate.parentElement) continue;
      const container =
        (candidate.closest &&
          candidate.closest("article, section, .card, .actions, [data-extension], [data-extension-page]")) ||
        doc.body;
      if (container && handledContainers.has(container)) {
        candidate.remove();
        replaced += 1;
        continue;
      }
      const link = createRepoLink(doc, targetUrl);
      candidate.replaceWith(link);
      if (container) handledContainers.add(container);
      replaced += 1;
    }

    let added = false;
    if (isExtensionPage(doc)) {
      const hadLink = !!doc.querySelector(REPO_LINK_SELECTOR);
      if (!hadLink) {
        insertRepoLink(doc, targetUrl);
        added = true;
      }
    }
    return { replaced, added, repoUrl: targetUrl };
  }

  function observe(doc, repoUrl) {
    if (!doc || !doc.documentElement) return () => {};
    let running = false;
    let scheduled = false;
    const run = () => {
      scheduled = false;
      if (running) return;
      running = true;
      try {
        replaceDownloadControls(doc, getRepoUrl(doc) || repoUrl);
      } finally {
        running = false;
      }
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      const scheduleFn = typeof global.requestAnimationFrame === "function"
        ? global.requestAnimationFrame
        : (fn) => setTimeout(fn, 50);
      scheduleFn(run);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    run();
    return () => observer.disconnect();
  }

  function install(doc, repoUrl) {
    const targetDoc = doc || global.document;
    if (!targetDoc) return null;
    const url = safeUrl(repoUrl, getRepoUrl(targetDoc));
    const result = replaceDownloadControls(targetDoc, url);
    const stop = observe(targetDoc, url);
    return { ...result, stop };
  }

  const api = {
    DEFAULT_REPO_URL,
    getRepoUrl,
    isExtensionPage,
    replaceDownloadControls,
    install,
  };

  global.BrowserDataUiPatcher = api;
  if (global.Scratch && global.Scratch.extensions) {
    global.Scratch.extensions.browserDataUiPatcher = api;
  }

  function autoRun() {
    const doc = global.document;
    if (!doc) return;
    if (!isExtensionPage(doc) && !doc.querySelector("a[download], [data-download], #downloadsPage")) return;
    const repoUrl = getRepoUrl(doc);
    replaceDownloadControls(doc, repoUrl);
    // Keep watching for client-rendered extension pages and late download controls.
    if (doc.documentElement) {
      let scheduled = false;
      const observer = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        setTimeout(() => {
          scheduled = false;
          replaceDownloadControls(doc, getRepoUrl(doc));
        }, 25);
      });
      observer.observe(doc.documentElement, { childList: true, subtree: true });
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", autoRun, { once: true });
    } else {
      autoRun();
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
