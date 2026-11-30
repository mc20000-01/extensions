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
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "2147483000";
    body.appendChild(overlay);
  }

  let canvas = overlay.querySelector("canvas");
  if (!canvas) {
    canvas = doc.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.pointerEvents = "none";
    overlay.appendChild(canvas);
  }
  const ctx = canvas.getContext("2d");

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
    const source = vm.renderer?.canvas || Array.from(doc.querySelectorAll("canvas")).find((c) => !overlay.contains(c));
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
    const r = stageRect();
    el.style.left = `${r.left + (Number(x) || 0)}px`;
    el.style.top = `${r.top + (Number(y) || 0)}px`;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
  };

  const ensureCanvas = () => {
    const r = stageRect();
    const w = Math.max(1, rt.stageWidth || 480);
    const h = Math.max(1, rt.stageHeight || 360);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.style.left = `${r.left}px`;
    canvas.style.top = `${r.top}px`;
  };

  const fire = (key, value) => {
    values.set(key, value);
    events.add(key);
    clicked.add(key);
  };

  const applyValue = (item, value) => {
    const key = item.id;
    if (item.type === "checkbox") {
      const checked = value === true || value === "true" || Number(value) === 1;
      values.set(key, checked);
      const input = item.el.querySelector("input");
      if (input) input.checked = checked;
      return;
    }
    if (item.type === "slider") {
      const n = Number(value) || 0;
      values.set(key, n);
      const input = item.el.querySelector("input");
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
      const button = item.el.querySelector("button");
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
      const control = item.el.querySelector("input, textarea, select");
      if (control) control.value = String(value ?? "");
      values.set(key, value);
      return;
    }
    if (item.type === "toggle") {
      const checked = value === true || value === "true" || Number(value) === 1;
      values.set(key, checked);
      const input = item.el.querySelector("input");
      if (input) input.checked = checked;
      return;
    }
    if (item.type === "radio") {
      const wanted = String(value ?? "");
      values.set(key, wanted);
      for (const input of Array.from(item.el.querySelectorAll("input"))) {
        input.checked = input.value === wanted;
      }
      return;
    }
    if (item.type === "listbox") {
      const wanted = String(value ?? "").split("|").map((part) => part.trim()).filter(Boolean);
      values.set(key, wanted.join("|"));
      const select = item.el.querySelector("select");
      if (select) {
        for (const option of Array.from(select.children)) {
          option.selected = wanted.includes(option.value);
        }
      }
      return;
    }
    if (item.type === "image") {
      values.set(key, value);
      const image = item.el.querySelector("img");
      if (image) image.src = String(value ?? "");
      return;
    }
    values.set(key, value);
    item.el.textContent = String(value ?? "");
  };

  const repositionAll = () => {
    for (const item of elements.values()) {
      place(item.el, item.x, item.y, item.w, item.h);
      if (item.type === "progress") applyValue(item, values.get(item.id) ?? 0);
    }
    ensureCanvas();
  };

  window.addEventListener("resize", repositionAll);

  const makeElement = (type, id, x, y, width, height, text, color) => {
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

    const makeInput = (inputType) => {
      const input = doc.createElement("input");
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
      select.style.width = "100%";
      select.style.height = "100%";
      select.style.background = "rgba(0, 0, 0, 0.45)";
      select.style.color = "#ffffff";
      select.addEventListener("change", (event) => fire(key, event.target.value));
      el.appendChild(select);
    } else if (t === "listbox") {
      const select = doc.createElement("select");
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
    } else {
      el.textContent = label;
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.color = "#ffffff";
      el.style.padding = "8px";
      el.style.borderRadius = "8px";
      el.style.whiteSpace = "pre-wrap";
      el.addEventListener("click", () => fire(key, true));
    }

    const item = { el, id: key, type: t, x: Number(x) || 0, y: Number(y) || 0, w, h, fill };
    elements.set(key, item);
    place(el, item.x, item.y, w, h);
    overlay.appendChild(el);
    if (t === "progress") applyValue(item, values.get(key) ?? 0);
    if (t === "dropdown" || t === "listbox" || t === "radio") setOptions(item, label);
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
  };

  const clearElements = () => {
    for (const item of elements.values()) item.el.remove();
    elements.clear();
    values.clear();
    events.clear();
    clicked.clear();
  };

  const setOptions = (item, text) => {
    const options = String(text ?? "").split("|").map((part) => part.trim()).filter(Boolean);
    item.options = options;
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
    const control = item.el.querySelector("select");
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
    ensureCanvas();
    if (!ctx) return;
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
    const el = doc.createElement("div");
    const r = stageRect();
    el.textContent = String(text ?? "");
    el.style.position = "absolute";
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${r.top + 16}px`;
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
