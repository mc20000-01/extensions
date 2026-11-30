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

  const panels = new Map();
  const clicked = new Set();

  const detectMod = () => {
    const ua = String(navigator.userAgent || "").toLowerCase();
    if (window.PenguinMod || ua.includes("penguinmod")) return "penguinmod";
    if (window.MistWarp || window.mistwarp || ua.includes("mistwarp")) return "mistwarp";
    if (window.TurboWarp || ua.includes("turbowarp")) return "turbowarp";
    return "scratch3";
  };

  const currentMod = detectMod();

  const ensureCanvas = () => {
    const source = vm.renderer?.canvas || doc.querySelector("canvas");
    const rect = source && source.getBoundingClientRect ? source.getBoundingClientRect() : null;
    const w = Math.max(1, rt.stageWidth || 480);
    const h = Math.max(1, rt.stageHeight || 360);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.style.left = `${rect ? rect.left : 0}px`;
    canvas.style.top = `${rect ? rect.top : 0}px`;
  };

  const createPanel = (id, anchor, width, height) => {
    const key = String(id);
    const w = Math.max(1, Number(width) || 160);
    const h = Math.max(1, Number(height) || 48);
    let el = panels.get(key);
    if (!el) {
      el = doc.createElement("div");
      el.style.position = "absolute";
      el.style.boxSizing = "border-box";
      el.style.background = "rgba(17, 17, 26, 0.88)";
      el.style.color = "#ffffff";
      el.style.padding = "8px";
      el.style.borderRadius = "8px";
      el.style.font = "12px/1.4 sans-serif";
      el.style.whiteSpace = "pre-wrap";
      el.style.pointerEvents = "auto";
      el.style.cursor = "pointer";
      el.addEventListener("click", () => clicked.add(key));
      overlay.appendChild(el);
      panels.set(key, el);
    }
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    const pad = 12;
    const a = String(anchor);
    const xs = {
      "top-left": pad,
      "top-right": window.innerWidth - w - pad,
      "bottom-left": pad,
      "bottom-right": window.innerWidth - w - pad,
      center: (window.innerWidth - w) / 2,
    };
    const ys = {
      "top-left": pad,
      "top-right": pad,
      "bottom-left": window.innerHeight - h - pad,
      "bottom-right": window.innerHeight - h - pad,
      center: (window.innerHeight - h) / 2,
    };
    el.style.left = `${Math.max(0, xs[a] ?? pad)}px`;
    el.style.top = `${Math.max(0, ys[a] ?? pad)}px`;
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
    el.textContent = String(text ?? "");
    el.style.position = "absolute";
    el.style.left = "50%";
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
