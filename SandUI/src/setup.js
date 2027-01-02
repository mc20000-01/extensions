export function setup() {
  const vm = Scratch.vm;
  const rt = vm.runtime;
  const doc = document;
  const body = doc.body || doc.documentElement;
  const overlayId = "__ui_extension_overlay__";

  let overlay = doc.getElementById(overlayId);
  if (!overlay) {
    overlay = doc.createElement("div");
    overlay.id = overlayId;
    body.appendChild(overlay);
  }
  overlay.style.position = "fixed";
  overlay.style.inset = "auto";
  overlay.style.transformOrigin = "0 0";
  overlay.style.overflow = "hidden";
  overlay.style.pointerEvents = "none";
  overlay.style.zIndex = "2147483000";

  let canvas = overlay.querySelector("canvas");
  if (!canvas) {
    canvas = doc.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.pointerEvents = "none";
    overlay.appendChild(canvas);
  }
  const ctx = canvas.getContext("2d");

  const styleId = "__ui_extension_styles__";
  if (!doc.getElementById(styleId)) {
    const style = doc.createElement("style");
    style.id = styleId;
    style.textContent = "@keyframes __ui_spin{to{transform:rotate(360deg)}}";
    (doc.head || doc.documentElement).appendChild(style);
  }

  const elements = new Map();
  const clicked = new Set();
  const values = new Map();
  const events = new Set();

  const detectMod = () => {
    const ua = String(navigator.userAgent || "").toLowerCase();
    if (window.PenguinMod || ua.includes("penguinmod")) return "penguinmod";
    if (window.MistWarp || window.mistwarp || ua.includes("mistwarp")) return "mistwarp";
    if (window.TurboWarp || ua.includes("turbowarp")) return "turbowarp";
    return "scratch3";
  };

  const currentMod = detectMod();

  const stageRect = () => {
    let source = vm.renderer?.canvas || null;
    if (!source) {
      const canvases = doc.querySelectorAll("canvas");
      for (let i = 0; i < canvases.length; i++) {
        const candidate = canvases[i];
        if (!overlay.contains(candidate)) {
          source = candidate;
          break;
        }
      }
    }
    if (source && source.getBoundingClientRect) {
      const r = source.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        width: r.width || rt.stageWidth || 480,
        height: r.height || rt.stageHeight || 360,
      };
    }
    return { left: 0, top: 0, width: rt.stageWidth || 480, height: rt.stageHeight || 360 };
  };

  const place = (el, x, y, w, h) => {
    el.style.left = `${Number(x) || 0}px`;
    el.style.top = `${Number(y) || 0}px`;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
  };

  const ensureCanvas = (wArg, hArg) => {
    const w = Math.max(1, Number(wArg) || rt.stageWidth || 480);
    const h = Math.max(1, Number(hArg) || rt.stageHeight || 360);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.style.left = "0px";
    canvas.style.top = "0px";
  };

  let lastHostedScale = false;
  let lastStageLeft = NaN;
  let lastStageTop = NaN;
  let lastStageWidth = NaN;
  let lastStageHeight = NaN;
  let lastStageW = NaN;
  let lastStageH = NaN;
  let overlayHosted = false;
  let hostedRenderer = null;

  // MistWarp, PenguinMod and TurboWarp render an overlay container inside the
  // stage, above the WebGL canvas (stage and sprites) and below monitors,
  // dragged sprites, questions and editor dialogs. Use it when available so
  // the UI stays clipped to the stage and scales with it automatically.
  const hostOverlay = () => {
    const renderer = vm.renderer;
    if (!renderer || typeof renderer.addOverlay !== "function") return false;
    if (overlayHosted && renderer === hostedRenderer) return true;
    const alreadyInContainer = Boolean(
      renderer.overlayContainer &&
      overlay.parentElement &&
      overlay.parentElement.parentElement === renderer.overlayContainer
    );
    if (!alreadyInContainer) {
      if (overlayHosted && hostedRenderer && typeof hostedRenderer.removeOverlay === "function") {
        try {
          hostedRenderer.removeOverlay(overlay);
        } catch {
          // Ignore a stale renderer overlay record.
        }
      }
      try {
        renderer.addOverlay(overlay, "scale");
      } catch {
        return false;
      }
    }
    overlayHosted = true;
    hostedRenderer = renderer;
    overlay.style.position = "absolute";
    overlay.style.inset = "auto";
    overlay.style.left = "0px";
    overlay.style.top = "0px";
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.transform = "none";
    overlay.style.transformOrigin = "0 0";
    overlay.style.overflow = "hidden";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "";
    return true;
  };

  const syncStage = (force = false) => {
    const sw = Math.max(1, Number(rt.stageWidth) || 480);
    const sh = Math.max(1, Number(rt.stageHeight) || 360);
    if (hostOverlay()) {
      if (!force && lastHostedScale && lastStageW === sw && lastStageH === sh) {
        return false;
      }
      lastHostedScale = true;
      lastStageW = sw;
      lastStageH = sh;
      ensureCanvas(sw, sh);
      return true;
    }
    const r = stageRect();
    if (
      !force &&
      !lastHostedScale &&
      lastStageLeft === r.left &&
      lastStageTop === r.top &&
      lastStageWidth === r.width &&
      lastStageHeight === r.height &&
      lastStageW === sw &&
      lastStageH === sh
    ) {
      return false;
    }
    lastHostedScale = false;
    lastStageLeft = r.left;
    lastStageTop = r.top;
    lastStageWidth = r.width;
    lastStageHeight = r.height;
    lastStageW = sw;
    lastStageH = sh;
    overlay.style.left = `${r.left}px`;
    overlay.style.top = `${r.top}px`;
    overlay.style.width = `${sw}px`;
    overlay.style.height = `${sh}px`;
    overlay.style.transform = `scale(${r.width / sw}, ${r.height / sh})`;
    ensureCanvas(sw, sh);
    return true;
  };

  const fire = (key, value) => {
    values.set(key, value);
    events.add(key);
    clicked.add(key);
  };

  const controlOf = (item) =>
    item.control || (item.control = item.el.querySelector("input, textarea, select"));

  const applyValue = (item, value) => {
    const key = item.id;
    if (item.type === "checkbox" || item.type === "toggle") {
      const checked = value === true || value === "true" || Number(value) === 1;
      values.set(key, checked);
      const input = controlOf(item);
      if (input) input.checked = checked;
      return;
    }
    if (item.type === "slider") {
      const n = Number(value) || 0;
      values.set(key, n);
      const input = controlOf(item);
      if (input) input.value = String(n);
      return;
    }
    if (item.type === "progress") {
      const n = Math.max(0, Math.min(100, Number(value) || 0));
      values.set(key, n);
      if (item.fill) item.fill.style.width = `${n}%`;
      return;
    }
    if (item.type === "button") {
      const button = item.button || (item.button = item.el.querySelector("button"));
      if (button) button.textContent = String(value ?? "");
      values.set(key, value);
      return;
    }
    if (
      item.type === "input" ||
      item.type === "textbox" ||
      item.type === "textarea" ||
      item.type === "password" ||
      item.type === "number" ||
      item.type === "email" ||
      item.type === "color" ||
      item.type === "date" ||
      item.type === "time" ||
      item.type === "dropdown"
    ) {
      const control = controlOf(item);
      if (control) control.value = String(value ?? "");
      values.set(key, value);
      return;
    }
    if (item.type === "radio") {
      const wanted = String(value ?? "");
      values.set(key, wanted);
      if (!item.radios) item.radios = Array.from(item.el.querySelectorAll("input"));
      for (const input of item.radios) {
        input.checked = input.value === wanted;
      }
      return;
    }
    if (item.type === "listbox") {
      const wanted = String(value ?? "")
        .split("|")
        .map((part) => part.trim())
        .filter(Boolean);
      values.set(key, wanted.join("|"));
      const select = controlOf(item);
      if (select) {
        for (const option of Array.from(select.children)) {
          option.selected = wanted.includes(option.value);
        }
      }
      return;
    }
    if (item.type === "image") {
      values.set(key, value);
      const image = item.image || (item.image = item.el.querySelector("img"));
      if (image) image.src = String(value ?? "");
      return;
    }
    if (item.type === "tabs" || item.type === "menu" || item.type === "toolbar") {
      const wanted = String(value ?? "");
      values.set(key, wanted);
      selectChoice(item, wanted);
      return;
    }
    if (
      item.type === "table" ||
      item.type === "tree" ||
      item.type === "terminal" ||
      item.type === "file"
    ) {
      values.set(key, value);
      return;
    }
    if (item.type === "divider" || item.type === "spacer" || item.type === "spinner") {
      values.set(key, value);
      return;
    }
    if (
      item.type === "label" ||
      item.type === "badge" ||
      item.type === "card" ||
      item.type === "modal" ||
      item.type === "panel"
    ) {
      values.set(key, value);
      setElementText(key, value);
      return;
    }
    values.set(key, value);
    item.el.textContent = String(value ?? "");
  };

  const repositionAll = (force = false) => {
    syncStage(force);
    for (const item of elements.values()) {
      place(item.el, item.x, item.y, item.w, item.h);
      if (item.type === "progress") applyValue(item, values.get(item.id) ?? 0);
    }
  };

  let canvasDrawn = false;
  let followPending = false;
  let observedCanvas = null;
  let resizeObserver = null;
  let mutationObserver = null;
  const stageCanvasSource = () => {
    let source = vm.renderer?.canvas || null;
    if (!source) {
      const canvases = doc.querySelectorAll("canvas");
      for (let i = 0; i < canvases.length; i++) {
        const candidate = canvases[i];
        if (!overlay.contains(candidate)) {
          source = candidate;
          break;
        }
      }
    }
    return source;
  };
  const scheduleFollow = () => {
    if (followPending) return;
    if (!(elements.size > 0 || canvasDrawn)) return;
    followPending = true;
    const run = () => {
      followPending = false;
      if (!(elements.size > 0 || canvasDrawn)) return;
      try {
        syncStage();
      } catch {
        // Ignore layout read errors while the editor is rebuilding the stage.
      }
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 16);
  };
  const attachStageObservers = () => {
    const source = stageCanvasSource();
    if (!source || source === observedCanvas) return;
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {
        // ignore observer errors
      }
    }
    if (mutationObserver) {
      try {
        mutationObserver.disconnect();
      } catch {
        // ignore observer errors
      }
    }
    observedCanvas = source;
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(scheduleFollow);
      resizeObserver.observe(source);
    }
    if (typeof MutationObserver === "function") {
      mutationObserver = new MutationObserver(scheduleFollow);
      let node = source.parentElement;
      for (let depth = 0; node && depth < 8; node = node.parentElement, depth++) {
        mutationObserver.observe(node, {
          attributes: true,
          attributeFilter: ["style", "class"],
        });
      }
    }
  };
  const updateFollow = () => {
    if (elements.size > 0 || canvasDrawn) attachStageObservers();
  };
  const markCanvasCleared = () => {
    canvasDrawn = false;
    updateFollow();
  };

  window.addEventListener("resize", scheduleFollow);
  window.addEventListener("scroll", scheduleFollow, true);
  document.addEventListener("scroll", scheduleFollow, true);
  try {
    if (typeof rt.on === "function") rt.on("STAGE_SIZE_CHANGED", scheduleFollow);
  } catch {
    // Older editors do not emit stage size events.
  }
  if (
    typeof ResizeObserver !== "function" &&
    typeof MutationObserver !== "function" &&
    typeof setInterval === "function"
  ) {
    setInterval(scheduleFollow, 250);
  }
  syncStage(true);

  const makeElement = (type, id, x, y, width, height, text, color) => {
    syncStage();
    const key = String(id);
    const w = Math.max(1, Number(width) || 160);
    const h = Math.max(1, Number(height) || 40);
    const label = String(text ?? "");
    const tint = String(color || "#ffffff");
    const old = elements.get(key);
    if (old) {
      old.el.remove();
      elements.delete(key);
      events.delete(key);
      clicked.delete(key);
    }

    const t = String(type || "panel");
    const el = doc.createElement("div");
    el.style.position = "absolute";
    el.style.boxSizing = "border-box";
    el.style.font = "13px/1.4 sans-serif";
    el.style.pointerEvents = "auto";
    let fill = null;
    let terminalLog = null;
    let terminalInput = null;
    let table = null;
    let tree = null;
    let body = null;
    let controlEl = null;
    let buttonEl = null;
    let imageEl = null;

    const makeInput = (inputType) => {
      const input = doc.createElement("input");
      controlEl = input;
      input.type = inputType;
      input.style.width = "100%";
      input.style.height = "100%";
      input.style.border = "1px solid rgba(255, 255, 255, 0.35)";
      input.style.borderRadius = "6px";
      input.style.background = "rgba(0, 0, 0, 0.45)";
      input.style.color = "#ffffff";
      input.style.padding = "0 8px";
      input.addEventListener("input", (event) =>
        fire(key, inputType === "number" ? Number(event.target.value) : event.target.value),
      );
      el.appendChild(input);
      return input;
    };

    if (t === "label") {
      el.textContent = label;
      el.style.color = tint;
      el.style.background = "transparent";
    } else if (t === "button") {
      const button = doc.createElement("button");
      buttonEl = button;
      button.textContent = label;
      button.style.width = "100%";
      button.style.height = "100%";
      button.style.border = "0";
      button.style.borderRadius = "6px";
      button.style.background = tint;
      button.style.color = "#11111a";
      button.style.cursor = "pointer";
      button.style.font = "inherit";
      button.addEventListener("click", () => fire(key, true));
      el.appendChild(button);
    } else if (t === "slider") {
      const input = doc.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "100";
      input.value = String(Number(values.get(key)) || 0);
      input.style.width = "100%";
      input.style.height = "100%";
      input.addEventListener("input", (event) => fire(key, Number(event.target.value)));
      el.appendChild(input);
    } else if (t === "checkbox") {
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.checked = values.get(key) === true || values.get(key) === "true";
      input.style.width = "100%";
      input.style.height = "100%";
      input.style.cursor = "pointer";
      input.addEventListener("change", (event) => fire(key, event.target.checked));
      el.appendChild(input);
    } else if (t === "toggle") {
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.checked = values.get(key) === true || values.get(key) === "true";
      input.style.width = "100%";
      input.style.height = "100%";
      input.style.accentColor = tint;
      input.style.cursor = "pointer";
      input.addEventListener("change", (event) => fire(key, event.target.checked));
      el.appendChild(input);
    } else if (
      t === "input" ||
      t === "textbox" ||
      t === "password" ||
      t === "number" ||
      t === "email" ||
      t === "color" ||
      t === "date" ||
      t === "time"
    ) {
      const inputType = t === "textbox" ? "text" : t;
      const input = makeInput(inputType);
      input.value = inputType === "number" ? String(Number(values.get(key)) || 0) : String(values.get(key) ?? label);
      if (inputType === "color" && !input.value) input.value = "#ffffff";
    } else if (t === "textarea") {
      const control = doc.createElement("textarea");
      controlEl = control;
      control.value = String(values.get(key) ?? label);
      control.style.width = "100%";
      control.style.height = "100%";
      control.style.resize = "none";
      control.style.border = "1px solid rgba(255, 255, 255, 0.35)";
      control.style.borderRadius = "6px";
      control.style.background = "rgba(0, 0, 0, 0.45)";
      control.style.color = "#ffffff";
      control.style.padding = "6px";
      control.addEventListener("input", (event) => fire(key, event.target.value));
      el.appendChild(control);
    } else if (t === "dropdown") {
      const select = doc.createElement("select");
      controlEl = select;
      select.style.width = "100%";
      select.style.height = "100%";
      select.style.background = "rgba(0, 0, 0, 0.45)";
      select.style.color = "#ffffff";
      select.addEventListener("change", (event) => fire(key, event.target.value));
      el.appendChild(select);
    } else if (t === "listbox") {
      const select = doc.createElement("select");
      controlEl = select;
      select.multiple = true;
      select.size = "4";
      select.style.width = "100%";
      select.style.height = "100%";
      select.style.background = "rgba(0, 0, 0, 0.45)";
      select.style.color = "#ffffff";
      select.addEventListener("change", () => {
        const chosen = Array.from(select.children)
          .filter((option) => option.selected)
          .map((option) => option.value);
        fire(key, chosen.join("|"));
      });
      el.appendChild(select);
    } else if (t === "radio") {
      el.style.display = "flex";
      el.style.alignItems = "center";
      el.style.color = tint;
    } else if (t === "image") {
      const image = doc.createElement("img");
      imageEl = image;
      image.src = label;
      image.alt = key;
      image.style.width = "100%";
      image.style.height = "100%";
      image.style.objectFit = "contain";
      el.appendChild(image);
      values.set(key, label);
    } else if (t === "progress") {
      el.style.background = "rgba(255, 255, 255, 0.18)";
      el.style.borderRadius = "999px";
      el.style.overflow = "hidden";
      fill = doc.createElement("div");
      fill.style.height = "100%";
      fill.style.width = "0%";
      fill.style.background = tint;
      el.appendChild(fill);
      values.set(key, Number(values.get(key)) || 0);
    } else if (t === "spinner") {
      el.style.display = "flex";
      el.style.alignItems = "center";
      el.style.justifyContent = "center";
      el.style.pointerEvents = "none";
      const spinner = doc.createElement("div");
      spinner.style.width = "24px";
      spinner.style.height = "24px";
      spinner.style.border = `2px solid ${tint}`;
      spinner.style.borderTopColor = "transparent";
      spinner.style.borderRadius = "50%";
      spinner.style.animation = "__ui_spin 1s linear infinite";
      el.appendChild(spinner);
    } else if (t === "badge") {
      el.textContent = label;
      el.style.display = "flex";
      el.style.alignItems = "center";
      el.style.justifyContent = "center";
      el.style.background = tint;
      el.style.color = "#11111a";
      el.style.borderRadius = "999px";
      el.style.padding = "0 8px";
      el.style.fontWeight = "600";
    } else if (t === "card") {
      el.textContent = label;
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.18)";
      el.style.borderTop = `3px solid ${tint}`;
      el.style.borderRadius = "8px";
      el.style.padding = "8px";
      el.style.whiteSpace = "pre-wrap";
    } else if (t === "divider") {
      el.style.borderTop = `2px solid ${tint}`;
    } else if (t === "spacer") {
      el.style.pointerEvents = "none";
    } else if (t === "tabs" || t === "menu" || t === "toolbar") {
      el.style.display = "flex";
      el.style.gap = "4px";
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.18)";
      el.style.borderRadius = "8px";
      el.style.padding = "4px";
      if (t === "menu") el.style.flexDirection = "column";
      if (t === "toolbar") el.style.alignItems = "center";
    } else if (t === "terminal") {
      el.style.display = "flex";
      el.style.flexDirection = "column";
      el.style.background = "rgba(0, 0, 0, 0.78)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.2)";
      el.style.borderRadius = "8px";
      el.style.overflow = "hidden";
      terminalLog = doc.createElement("div");
      terminalLog.style.flex = "1";
      terminalLog.style.overflow = "auto";
      terminalLog.style.padding = "6px 8px";
      terminalLog.style.font = "12px/1.4 ui-monospace, monospace";
      terminalLog.style.whiteSpace = "pre-wrap";
      terminalLog.style.wordBreak = "break-word";
      const form = doc.createElement("form");
      form.style.display = "flex";
      form.style.alignItems = "center";
      form.style.gap = "6px";
      form.style.padding = "6px";
      form.style.borderTop = "1px solid rgba(255, 255, 255, 0.18)";
      const prompt = doc.createElement("span");
      prompt.textContent = ">";
      prompt.style.color = tint;
      prompt.style.font = "12px ui-monospace, monospace";
      terminalInput = doc.createElement("input");
      terminalInput.style.flex = "1";
      terminalInput.style.minWidth = "0";
      terminalInput.style.border = "0";
      terminalInput.style.background = "transparent";
      terminalInput.style.color = "#ffffff";
      terminalInput.style.font = "12px ui-monospace, monospace";
      terminalInput.style.outline = "none";
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const command = terminalInput.value;
        if (!command) return;
        terminalAppend(item, `> ${command}`);
        terminalInput.value = "";
        fire(key, command);
      });
      form.appendChild(prompt);
      form.appendChild(terminalInput);
      el.appendChild(terminalLog);
      el.appendChild(form);
      values.set(key, "");
    } else if (t === "table") {
      el.style.overflow = "auto";
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.18)";
      el.style.borderRadius = "8px";
      table = doc.createElement("table");
      table.style.width = "100%";
      table.style.borderCollapse = "collapse";
      table.style.font = "12px/1.4 sans-serif";
      el.appendChild(table);
    } else if (t === "tree") {
      el.style.overflow = "auto";
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.18)";
      el.style.borderRadius = "8px";
      el.style.padding = "4px";
    } else if (t === "modal") {
      el.style.display = "flex";
      el.style.flexDirection = "column";
      el.style.background = "rgba(17, 17, 26, 0.98)";
      el.style.border = "1px solid rgba(255, 255, 255, 0.3)";
      el.style.borderRadius = "10px";
      el.style.boxShadow = "0 12px 40px rgba(0, 0, 0, 0.5)";
      el.style.overflow = "hidden";
      const header = doc.createElement("div");
      header.style.display = "flex";
      header.style.alignItems = "center";
      header.style.justifyContent = "space-between";
      header.style.gap = "8px";
      header.style.padding = "8px 10px";
      header.style.borderBottom = "1px solid rgba(255, 255, 255, 0.18)";
      const title = doc.createElement("strong");
      title.textContent = label || key;
      const close = doc.createElement("button");
      close.type = "button";
      close.textContent = "x";
      close.style.border = "0";
      close.style.background = "transparent";
      close.style.color = "#ffffff";
      close.style.cursor = "pointer";
      close.style.font = "14px sans-serif";
      close.addEventListener("click", () => {
        fire(key, "closed");
        setVisible(key, false);
      });
      header.appendChild(title);
      header.appendChild(close);
      body = doc.createElement("div");
      body.textContent = String(values.get(key) ?? "");
      body.style.flex = "1";
      body.style.overflow = "auto";
      body.style.padding = "10px";
      body.style.whiteSpace = "pre-wrap";
      el.appendChild(header);
      el.appendChild(body);
    } else if (t === "file") {
      const input = doc.createElement("input");
      controlEl = input;
      input.type = "file";
      input.style.width = "100%";
      input.style.height = "100%";
      input.style.color = "#ffffff";
      input.addEventListener("change", () => {
        const files = Array.from(input.files || [])
          .map((file) => file.name)
          .join("|");
        fire(key, files);
      });
      el.appendChild(input);
      values.set(key, "");
    } else {
      el.textContent = label;
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.color = "#ffffff";
      el.style.padding = "8px";
      el.style.borderRadius = "8px";
      el.style.whiteSpace = "pre-wrap";
      el.addEventListener("click", () => fire(key, true));
    }

    const item = {
      el,
      id: key,
      type: t,
      x: Number(x) || 0,
      y: Number(y) || 0,
      w,
      h,
      fill,
      log: terminalLog,
      input: terminalInput,
      table,
      tree,
      body,
      tint,
      choices: [],
      control: controlEl,
      button: buttonEl,
      image: imageEl,
      radios: null,
    };
    elements.set(key, item);
    place(el, item.x, item.y, w, h);
    overlay.appendChild(el);
    updateFollow();
    if (t === "progress") applyValue(item, values.get(key) ?? 0);
    if (
      t === "dropdown" ||
      t === "listbox" ||
      t === "radio" ||
      t === "tabs" ||
      t === "menu" ||
      t === "toolbar" ||
      t === "table" ||
      t === "tree"
    ) {
      setOptions(item, label);
    }
    if (t === "terminal") {
      if (!values.has(`${key}.__mode`)) values.set(`${key}.__mode`, "plain");
      item.maxLines = DEFAULT_TERMINAL_MAX_LINES;
      if (label) renderTerminalText(item, label, false);
      scheduleTerminalScroll(item);
    }
    if (!values.has(key)) {
      if (t === "slider") values.set(key, Number(label) || 0);
      else if (t === "checkbox" || t === "toggle") values.set(key, false);
      else if (t === "dropdown") values.set(key, item.options?.[0] ?? "");
      else if (t === "listbox") values.set(key, "");
      else if (t === "terminal") values.set(key, "");
      else values.set(key, label);
    }
    return item;
  };

  const removeElement = (id) => {
    const key = String(id);
    const item = elements.get(key);
    if (item) item.el.remove();
    elements.delete(key);
    values.delete(key);
    events.delete(key);
    clicked.delete(key);
    updateFollow();
  };

  const clearElements = () => {
    for (const item of elements.values()) item.el.remove();
    elements.clear();
    values.clear();
    events.clear();
    clicked.clear();
    updateFollow();
  };

  const selectChoice = (item, value) => {
    const wanted = String(value ?? "");
    for (const choice of item.choices || []) {
      const active = choice.value === wanted;
      choice.button.style.background = active ? "rgba(255, 255, 255, 0.16)" : "transparent";
      choice.button.style.color = active ? "#ffffff" : "rgba(255, 255, 255, 0.7)";
    }
  };

  const setTable = (item, text) => {
    const table = item.table;
    if (!table) return;
    const value = String(text ?? "");
    if (item.tableText === value) return;
    item.tableText = value;
    const rows = value
      .split(";")
      .map((row) => row.trim())
      .filter(Boolean)
      .map((row) => row.split("|").map((cell) => cell.trim()));
    table.innerHTML = "";
    if (!rows.length) return;
    const thead = doc.createElement("thead");
    const headRow = doc.createElement("tr");
    for (const cell of rows[0]) {
      const th = doc.createElement("th");
      th.textContent = cell;
      th.style.padding = "5px 6px";
      th.style.textAlign = "left";
      th.style.borderBottom = "1px solid rgba(255, 255, 255, 0.2)";
      th.style.background = "rgba(255, 255, 255, 0.06)";
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = doc.createElement("tbody");
    for (const row of rows.slice(1)) {
      const tr = doc.createElement("tr");
      tr.style.cursor = "pointer";
      for (const cell of row) {
        const td = doc.createElement("td");
        td.textContent = cell;
        td.style.padding = "4px 6px";
        td.style.borderBottom = "1px solid rgba(255, 255, 255, 0.1)";
        tr.appendChild(td);
      }
      tr.addEventListener("click", () => fire(item.id, row.join("|")));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  };

  const setTree = (item, text) => {
    const value = String(text ?? "");
    if (item.treeText === value) return;
    item.treeText = value;
    item.el.innerHTML = "";
    const nodes = value
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    for (const node of nodes) {
      const depth = (node.match(/^-+/) || [""])[0].length;
      const label = node.replace(/^-+/, "");
      const row = doc.createElement("div");
      row.textContent = label;
      row.style.padding = `4px 6px 4px ${6 + depth * 14}px`;
      row.style.cursor = "pointer";
      row.style.borderRadius = "5px";
      row.addEventListener("click", () => fire(item.id, label));
      row.addEventListener("mouseenter", () => {
        row.style.background = "rgba(255, 255, 255, 0.08)";
      });
      row.addEventListener("mouseleave", () => {
        row.style.background = "transparent";
      });
      item.el.appendChild(row);
    }
  };

  const setOptions = (item, text) => {
    if (item.type === "table") {
      setTable(item, text);
      return;
    }
    if (item.type === "tree") {
      setTree(item, text);
      return;
    }
    const options = String(text ?? "")
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    const previous = item.options;
    const unchanged =
      Array.isArray(previous) &&
      previous.length === options.length &&
      previous.every((value, index) => value === options[index]);
    item.options = options;
    if (unchanged) {
      if (
        item.type === "tabs" ||
        item.type === "menu" ||
        item.type === "toolbar" ||
        item.type === "radio"
      ) {
        applyValue(item, values.get(item.id) ?? (item.type === "radio" ? "" : options[0] ?? ""));
        return;
      }
      const existing = controlOf(item);
      if (existing) {
        if (item.type === "listbox") applyValue(item, values.get(item.id) ?? "");
        else existing.value = String(values.get(item.id) ?? options[0] ?? "");
        return;
      }
    }
    if (item.type === "tabs" || item.type === "menu" || item.type === "toolbar") {
      item.el.innerHTML = "";
      item.choices = [];
      for (const optionText of options) {
        const button = doc.createElement("button");
        button.type = "button";
        button.textContent = optionText;
        button.style.border = "0";
        button.style.borderRadius = "6px";
        button.style.background = "transparent";
        button.style.color = "rgba(255, 255, 255, 0.7)";
        button.style.padding = "5px 8px";
        button.style.cursor = "pointer";
        button.style.font = "inherit";
        button.style.textAlign = item.type === "menu" ? "left" : "center";
        button.addEventListener("click", () => {
          fire(item.id, optionText);
          applyValue(item, optionText);
        });
        item.el.appendChild(button);
        item.choices.push({ button, value: optionText });
      }
      applyValue(item, values.get(item.id) ?? options[0] ?? "");
      return;
    }
    if (item.type === "radio") {
      for (const child of Array.from(item.el.children)) child.remove();
      for (const optionText of options) {
        const wrap = doc.createElement("label");
        wrap.style.marginRight = "8px";
        const input = doc.createElement("input");
        input.type = "radio";
        input.name = item.id;
        input.value = optionText;
        input.addEventListener("change", (event) => {
          if (event.target.checked) fire(item.id, optionText);
        });
        const caption = doc.createElement("span");
        caption.textContent = optionText;
        wrap.appendChild(input);
        wrap.appendChild(caption);
        item.el.appendChild(wrap);
      }
      applyValue(item, values.get(item.id) ?? "");
      return;
    }
    const control = controlOf(item);
    if (!control) return;
    for (const child of Array.from(control.children)) child.remove();
    for (const optionText of options) {
      const option = doc.createElement("option");
      option.value = optionText;
      option.textContent = optionText;
      control.appendChild(option);
    }
    if (item.type === "listbox") applyValue(item, values.get(item.id) ?? "");
    else control.value = String(values.get(item.id) ?? options[0] ?? "");
  };

  const ANSI_FG = {
    30: "#000000",
    31: "#ff6b6b",
    32: "#7ee787",
    33: "#f2cc60",
    34: "#79c0ff",
    35: "#d2a8ff",
    36: "#56d4dd",
    37: "#e6edf3",
    90: "#8b949e",
    91: "#ffa198",
    92: "#aff5b4",
    93: "#f8e3a1",
    94: "#a5d6ff",
    95: "#e2c5ff",
    96: "#8be9f0",
    97: "#ffffff",
  };
  const ANSI_BG = {
    40: "#000000",
    41: "#8b1d1d",
    42: "#1f6f43",
    43: "#7a5b00",
    44: "#1f4e8c",
    45: "#6a3f91",
    46: "#0f6a73",
    47: "#6e7681",
    100: "#484f58",
    101: "#b62324",
    102: "#2ea043",
    103: "#9e6a03",
    104: "#388bfd",
    105: "#a371f7",
    106: "#39c5cf",
    107: "#ffffff",
  };
  const ANSI_SEQUENCE_RE = /(?:\x1b|\\x1b|\\e|\\033|\^\[)\[([0-9;?]*)([@-~])/g;
  const COLOR_MARKUP_RE = /\[(\/)?([a-zA-Z]+|#[0-9a-fA-F]{3,8})\]/g;
  const ALLOWED_HTML_TAGS = new Set([
    "SPAN",
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "S",
    "BR",
    "DIV",
    "P",
  ]);
  const ALLOWED_HTML_STYLES = new Set([
    "color",
    "background-color",
    "font-weight",
    "font-style",
    "text-decoration",
  ]);
  const UNSAFE_HTML_STYLE_RE = /url\(|expression\(|javascript:/i;

  const terminalModeOf = (item) => {
    const mode = String(values.get(`${item.id}.__mode`) || "plain").toLowerCase();
    if (mode === "ansi" || mode === "ansi-caret" || mode === "caret" || mode === "esc" || mode === "escape") return "ansi";
    if (mode === "html") return "html";
    if (mode === "color") return "color";
    return "plain";
  };

  const colorSpan = (text, color) => {
    const span = doc.createElement("span");
    span.style.color = color;
    span.textContent = text;
    return span;
  };

  const appendAnsi = (target, text) => {
    const input = String(text ?? "");
    // Supports real ESC CSI (\x1b[...m), caret notation (^[[...m), and common literal forms (\e[...m, \033[...m).
    const re = ANSI_SEQUENCE_RE;
    re.lastIndex = 0;
    let last = 0;
    let match;
    let fg = null;
    let bg = null;
    let bold = false;
    let dim = false;
    let italic = false;
    let underline = false;

    const emit = (chunk) => {
      if (!chunk) return;
      const span = doc.createElement("span");
      span.textContent = chunk;
      if (fg) span.style.color = fg;
      if (bg) {
        span.style.background = bg;
        span.style.borderRadius = "2px";
      }
      if (bold) span.style.fontWeight = "700";
      if (dim) span.style.opacity = "0.75";
      if (italic) span.style.fontStyle = "italic";
      if (underline) span.style.textDecoration = "underline";
      target.appendChild(span);
    };

    while ((match = re.exec(input))) {
      emit(input.slice(last, match.index));
      const command = match[2];
      if (command === "m") {
        const codes = (match[1] || "0")
          .split(";")
          .filter((part) => part !== "")
          .map((part) => Number(part));
        if (!codes.length) codes.push(0);
        for (let i = 0; i < codes.length; i++) {
          const code = codes[i];
          if (code === 0) {
            fg = bg = null;
            bold = dim = italic = underline = false;
          } else if (code === 1) bold = true;
          else if (code === 2) dim = true;
          else if (code === 3) italic = true;
          else if (code === 4) underline = true;
          else if (code === 22) {
            bold = false;
            dim = false;
          } else if (code === 23) italic = false;
          else if (code === 24) underline = false;
          else if (code === 39) fg = null;
          else if (code === 49) bg = null;
          else if (ANSI_FG[code]) fg = ANSI_FG[code];
          else if (ANSI_BG[code]) bg = ANSI_BG[code];
          else if (code === 38 || code === 48) {
            const isFg = code === 38;
            if (codes[i + 1] === 5 && Number.isFinite(codes[i + 2])) {
              const n = Math.max(0, Math.min(255, codes[i + 2]));
              const color =
                n < 16
                  ? (isFg ? ANSI_FG : ANSI_BG)[(n < 8 ? (isFg ? 30 : 40) : (isFg ? 90 : 100)) + (n % 8)] || null
                  : n < 232
                  ? (() => {
                      const m = n - 16;
                      const r = Math.floor(m / 36);
                      const g = Math.floor((m % 36) / 6);
                      const b = m % 6;
                      const to = (v) => (v === 0 ? 0 : 55 + v * 40);
                      return `rgb(${to(r)}, ${to(g)}, ${to(b)})`;
                    })()
                  : (() => {
                      const v = 8 + (n - 232) * 10;
                      return `rgb(${v}, ${v}, ${v})`;
                    })();
              if (isFg) fg = color;
              else bg = color;
              i += 2;
            } else if (codes[i + 1] === 2 && [codes[i + 2], codes[i + 3], codes[i + 4]].every(Number.isFinite)) {
              const color = `rgb(${codes[i + 2]}, ${codes[i + 3]}, ${codes[i + 4]})`;
              if (isFg) fg = color;
              else bg = color;
              i += 4;
            }
          }
        }
      }
      // Non-SGR CSI sequences are intentionally consumed (stripped) so logs don't show raw control codes.
      last = re.lastIndex;
    }
    emit(input.slice(last));
  };

  const appendColorMarkup = (target, text) => {
    const input = String(text ?? "");
    const re = COLOR_MARKUP_RE;
    re.lastIndex = 0;
    const stack = [];
    let last = 0;
    let match;

    const emit = (chunk) => {
      if (!chunk) return;
      const span = doc.createElement("span");
      span.textContent = chunk;
      const color = stack[stack.length - 1];
      if (color) span.style.color = color;
      target.appendChild(span);
    };

    while ((match = re.exec(input))) {
      emit(input.slice(last, match.index));
      const isClose = !!match[1];
      const token = match[2];
      if (isClose) {
        if (!stack.length) emit(match[0]);
        else stack.pop();
      } else {
        const color = token.startsWith("#") ? token : token.toLowerCase();
        stack.push(color);
      }
      last = re.lastIndex;
    }
    emit(input.slice(last));
  };

  const appendHtml = (target, text) => {
    const tpl = doc.createElement("template");
    tpl.innerHTML = String(text ?? "");

    const sanitizeStyle = (styleValue) => {
      const out = [];
      for (const part of String(styleValue || "").split(";")) {
        const [rawProp, ...rest] = part.split(":");
        if (!rawProp || !rest.length) continue;
        const prop = rawProp.trim().toLowerCase();
        const value = rest.join(":").trim();
        if (!ALLOWED_HTML_STYLES.has(prop) || !value) continue;
        if (UNSAFE_HTML_STYLE_RE.test(value)) continue;
        out.push(`${prop}: ${value}`);
      }
      return out.join("; ");
    };

    const cloneNode = (node) => {
      if (node.nodeType === 3) return doc.createTextNode(node.nodeValue || "");
      if (node.nodeType !== 1) return doc.createDocumentFragment();
      const tag = node.tagName.toUpperCase();
      if (tag === "BR") return doc.createElement("br");
      if (!ALLOWED_HTML_TAGS.has(tag)) {
        const frag = doc.createDocumentFragment();
        for (const child of Array.from(node.childNodes)) frag.appendChild(cloneNode(child));
        return frag;
      }
      const el = doc.createElement(tag.toLowerCase());
      if (node.hasAttribute("style")) {
        const style = sanitizeStyle(node.getAttribute("style"));
        if (style) el.setAttribute("style", style);
      }
      if (tag === "SPAN" && node.hasAttribute("data-color")) {
        const color = String(node.getAttribute("data-color") || "");
        if (/^#([0-9a-f]{3,8})$/i.test(color) || /^[a-z]+$/i.test(color)) el.style.color = color;
      }
      for (const child of Array.from(node.childNodes)) el.appendChild(cloneNode(child));
      return el;
    };

    const frag = doc.createDocumentFragment();
    for (const child of Array.from(tpl.content.childNodes)) frag.appendChild(cloneNode(child));
    target.appendChild(frag);
  };

  const DEFAULT_TERMINAL_MAX_LINES = 500;
  const terminalScrollQueue = new Set();
  let terminalScrollPending = false;
  const flushTerminalScroll = () => {
    terminalScrollPending = false;
    for (const queued of terminalScrollQueue) {
      if (queued.log) queued.log.scrollTop = queued.log.scrollHeight;
    }
    terminalScrollQueue.clear();
  };
  const scheduleTerminalScroll = (item) => {
    terminalScrollQueue.add(item);
    if (terminalScrollPending) return;
    terminalScrollPending = true;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(flushTerminalScroll);
    } else {
      Promise.resolve().then(flushTerminalScroll);
    }
  };
  const terminalLineLimit = (item) => {
    const configured = Math.trunc(Number(item.maxLines));
    return Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_TERMINAL_MAX_LINES;
  };
  const trimTerminal = (item) => {
    if (!Array.isArray(item.lines)) return;
    const limit = terminalLineLimit(item);
    const removeCount = item.lines.length - limit;
    if (removeCount <= 0) return;
    item.lines.splice(0, removeCount);
    if (!item.log) return;
    for (let i = 0; i < removeCount; i++) {
      const first = item.log.firstChild;
      if (!first) break;
      item.log.removeChild(first);
    }
  };
  const renderTerminalText = (item, text, append = false) => {
    if (!item.log) return;
    const value = String(text ?? "");
    if (!append) {
      item.log.innerHTML = "";
      item.lines = [];
    }
    if (!Array.isArray(item.lines)) item.lines = [];
    item.lines.push(value);
    const mode = terminalModeOf(item);
    const line = doc.createElement("div");
    line.style.minHeight = "1.2em";
    if (mode === "ansi") appendAnsi(line, value);
    else if (mode === "html") appendHtml(line, value);
    else if (mode === "color") appendColorMarkup(line, value);
    else line.textContent = value;
    item.log.appendChild(line);
    trimTerminal(item);
    scheduleTerminalScroll(item);
  };

  const terminalAppend = (item, text) => {
    if (!item.log) return;
    renderTerminalText(item, text, true);
  };

  const clearTerminalOutput = (id) => {
    const item = elements.get(String(id));
    if (!item || !item.log) return;
    item.log.innerHTML = "";
    item.lines = [];
    values.set(item.id, "");
  };

  const setTerminalModeById = (id, mode) => {
    const item = elements.get(String(id));
    if (!item || item.type !== "terminal") return;
    const next = String(mode || "plain").toLowerCase();
    values.set(`${item.id}.__mode`, next);
    if (item.log) {
      const lines = Array.isArray(item.lines) ? item.lines.slice() : [];
      item.log.innerHTML = "";
      item.lines = [];
      for (const line of lines) renderTerminalText(item, line, true);
    }
  };

  const setTerminalMaxLinesById = (id, count) => {
    const item = elements.get(String(id));
    if (!item || item.type !== "terminal") return;
    const next = Math.trunc(Number(count));
    if (!Number.isFinite(next) || next < 1) return;
    item.maxLines = next;
    trimTerminal(item);
    scheduleTerminalScroll(item);
  };

  const setElementText = (id, text) => {
    const item = elements.get(String(id));
    if (!item) return;
    const value = String(text ?? "");
    values.set(item.id, value);
    if (item.type === "terminal") {
      renderTerminalText(item, value, false);
      return;
    }
    if (
      item.type === "table" ||
      item.type === "tree" ||
      item.type === "dropdown" ||
      item.type === "listbox" ||
      item.type === "radio" ||
      item.type === "tabs" ||
      item.type === "menu" ||
      item.type === "toolbar"
    ) {
      setOptions(item, value);
      return;
    }
    if (
      item.type === "button" ||
      item.type === "input" ||
      item.type === "textbox" ||
      item.type === "textarea" ||
      item.type === "password" ||
      item.type === "number" ||
      item.type === "email" ||
      item.type === "color" ||
      item.type === "date" ||
      item.type === "time" ||
      item.type === "slider" ||
      item.type === "checkbox" ||
      item.type === "toggle" ||
      item.type === "progress" ||
      item.type === "image"
    ) {
      applyValue(item, value);
      return;
    }
    if (
      item.type === "file" ||
      item.type === "divider" ||
      item.type === "spacer" ||
      item.type === "spinner"
    ) {
      return;
    }
    if (item.body) {
      item.body.textContent = value;
      return;
    }
    item.el.textContent = value;
  };

  const appendElement = (id, text) => {
    const item = elements.get(String(id));
    if (!item) return;
    const value = String(text ?? "");
    if (item.type === "terminal") {
      terminalAppend(item, value);
      values.set(item.id, value);
      return;
    }
    if (
      item.type === "textarea" ||
      item.type === "input" ||
      item.type === "textbox" ||
      item.type === "password" ||
      item.type === "number" ||
      item.type === "email" ||
      item.type === "color" ||
      item.type === "date" ||
      item.type === "time"
    ) {
      const control = controlOf(item);
      if (control) {
        control.value = `${control.value}${value}`;
        values.set(item.id, control.value);
      }
      return;
    }
    if (item.type === "table") {
      if (item.table) {
        const row = doc.createElement("tr");
        for (const cell of value.split("|").map((part) => part.trim())) {
          const td = doc.createElement("td");
          td.textContent = cell;
          td.style.padding = "4px 6px";
          td.style.borderBottom = "1px solid rgba(255, 255, 255, 0.1)";
          row.appendChild(td);
        }
        const tbody = item.table.querySelector("tbody") || item.table.appendChild(doc.createElement("tbody"));
        tbody.appendChild(row);
      }
      values.set(item.id, value);
      return;
    }
    if (item.type === "tree") {
      const row = doc.createElement("div");
      row.textContent = value;
      row.style.padding = "4px 6px";
      row.style.cursor = "pointer";
      row.addEventListener("click", () => fire(item.id, value));
      item.el.appendChild(row);
      values.set(item.id, value);
      return;
    }
    if (item.type === "listbox") {
      const select = controlOf(item);
      if (select) {
        const option = doc.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
      }
      values.set(item.id, value);
      return;
    }
    if (
      item.type === "dropdown" ||
      item.type === "radio" ||
      item.type === "tabs" ||
      item.type === "menu" ||
      item.type === "toolbar"
    ) {
      setOptions(item, [...(item.options || []), value].join("|"));
      return;
    }
    if (item.body) {
      item.body.textContent = `${item.body.textContent || ""}${value}`;
      values.set(item.id, item.body.textContent);
      return;
    }
    if (item.type === "button") {
      const button = item.button || (item.button = item.el.querySelector("button"));
      if (button) {
        button.textContent = `${button.textContent || ""}${value}`;
        values.set(item.id, button.textContent);
      }
      return;
    }
    if (
      item.type === "file" ||
      item.type === "divider" ||
      item.type === "spacer" ||
      item.type === "spinner" ||
      item.type === "slider" ||
      item.type === "checkbox" ||
      item.type === "toggle" ||
      item.type === "progress" ||
      item.type === "image"
    ) {
      return;
    }
    item.el.textContent = `${item.el.textContent || ""}${value}`;
    values.set(item.id, item.el.textContent);
  };

  const moveElement = (id, x, y, w, h) => {
    syncStage();
    const item = elements.get(String(id));
    if (!item) return;
    item.x = Number(x) || 0;
    item.y = Number(y) || 0;
    item.w = Math.max(1, Number(w) || item.w);
    item.h = Math.max(1, Number(h) || item.h);
    place(item.el, item.x, item.y, item.w, item.h);
    if (item.type === "progress") applyValue(item, values.get(item.id) ?? 0);
  };

  const setEnabled = (id, enabled) => {
    const item = elements.get(String(id));
    if (!item) return;
    const on = enabled === true || enabled === "true" || Number(enabled) === 1;
    item.enabled = on;
    item.el.style.opacity = on ? "" : "0.45";
    item.el.style.pointerEvents = on ? "auto" : "none";
    for (const control of Array.from(item.el.querySelectorAll("input, button, select, textarea"))) {
      control.disabled = !on;
    }
  };

  const pushTooltip = (text, x, y, seconds) => {
    syncStage();
    const el = doc.createElement("div");
    el.textContent = String(text ?? "");
    el.style.position = "absolute";
    el.style.left = `${Number(x) || 0}px`;
    el.style.top = `${Number(y) || 0}px`;
    el.style.background = "rgba(17, 17, 26, 0.95)";
    el.style.color = "#ffffff";
    el.style.border = "1px solid rgba(255, 255, 255, 0.2)";
    el.style.padding = "6px 10px";
    el.style.borderRadius = "6px";
    el.style.font = "12px/1.4 sans-serif";
    el.style.pointerEvents = "none";
    overlay.appendChild(el);
    setTimeout(() => el.remove(), Math.max(0, Number(seconds) || 2) * 1000);
  };

  const setVisible = (id, visible) => {
    const item = elements.get(String(id));
    if (item) item.el.style.display = visible ? "" : "none";
  };

  const createPanel = (id, anchor, width, height) => {
    const w = Math.max(1, Number(width) || 160);
    const h = Math.max(1, Number(height) || 48);
    const a = String(anchor);
    const xs = {
      "top-left": 0,
      "top-right": (rt.stageWidth || 480) - w,
      "bottom-left": 0,
      "bottom-right": (rt.stageWidth || 480) - w,
      center: ((rt.stageWidth || 480) - w) / 2,
    };
    const ys = {
      "top-left": 0,
      "top-right": 0,
      "bottom-left": (rt.stageHeight || 360) - h,
      "bottom-right": (rt.stageHeight || 360) - h,
      center: ((rt.stageHeight || 360) - h) / 2,
    };
    makeElement("panel", id, xs[a] ?? 0, ys[a] ?? 0, w, h, "", "#ffffff");
  };

  const renderShape = (shape, x, y, w, h, color, text) => {
    syncStage();
    if (!ctx) return;
    canvasDrawn = true;
    updateFollow();
    const px = Number(x) || 0;
    const py = Number(y) || 0;
    const pw = Math.max(1, Number(w) || 40);
    const ph = Math.max(1, Number(h) || 40);
    ctx.save();
    ctx.fillStyle = color || "#ffffff";
    ctx.strokeStyle = color || "#ffffff";
    ctx.lineWidth = Math.max(1, ph / 8);
    if (shape === "circle") {
      ctx.beginPath();
      ctx.arc(px + pw / 2, py + ph / 2, Math.min(pw, ph) / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === "line") {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + pw, py + ph);
      ctx.stroke();
    } else if (shape === "text") {
      ctx.font = `${ph}px sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(String(text ?? ""), px, py);
    } else {
      ctx.fillRect(px, py, pw, ph);
    }
    ctx.restore();
  };

  const pushToast = (text, seconds) => {
    syncStage();
    const el = doc.createElement("div");
    const sw = Math.max(1, Number(rt.stageWidth) || 480);
    el.textContent = String(text ?? "");
    el.style.position = "absolute";
    el.style.left = `${sw / 2}px`;
    el.style.top = "16px";
    el.style.transform = "translateX(-50%)";
    el.style.background = "rgba(17, 17, 26, 0.9)";
    el.style.color = "#ffffff";
    el.style.padding = "8px 14px";
    el.style.borderRadius = "999px";
    el.style.font = "13px/1.4 sans-serif";
    el.style.pointerEvents = "none";
    overlay.appendChild(el);
    setTimeout(() => el.remove(), Math.max(0, Number(seconds) || 2) * 1000);
  };
}
