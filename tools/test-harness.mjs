// Shared sandbox for loading built extensions in tests and benchmarks.
import fs from "node:fs";
import nodeVm from "node:vm";
import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

class FakeEventTarget {
  constructor() {
    this._listeners = new Map();
  }
  addEventListener(type, fn, options) {
    if (typeof fn !== "function") return;
    const capture = typeof options === "boolean" ? options : Boolean(options && options.capture);
    const key = type + (capture ? ":capture" : "");
    let list = this._listeners.get(key);
    if (!list) {
      list = [];
      this._listeners.set(key, list);
    }
    if (!list.includes(fn)) list.push(fn);
  }
  removeEventListener(type, fn, options) {
    const capture = typeof options === "boolean" ? options : Boolean(options && options.capture);
    const key = type + (capture ? ":capture" : "");
    const list = this._listeners.get(key);
    if (!list) return;
    const index = list.indexOf(fn);
    if (index !== -1) list.splice(index, 1);
  }
  dispatchEvent(event) {
    const type = typeof event === "string" ? event : event.type;
    const ev = typeof event === "string" ? { type } : event;
    for (const capture of [true, false]) {
      const key = type + (capture ? ":capture" : "");
      const list = (this._listeners.get(key) || []).slice();
      for (const fn of list) {
        try {
          fn.call(this, ev);
        } catch {
          // listener errors should not stop the test worker
        }
      }
    }
    return true;
  }
  click() {
    this.dispatchEvent({ type: "click", target: this });
  }
}

class FakeNode {
  constructor(nodeType, ownerDocument) {
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this._text = "";
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get children() {
    return this.childNodes.filter((node) => node.nodeType === 1);
  }
  get childElementCount() {
    return this.children.length;
  }
  appendChild(child) {
    if (!child) return child;
    if (child.nodeType === 11) {
      const children = child.childNodes.slice();
      for (const node of children) this.appendChild(node);
      return child;
    }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  removeChild(child) {
    const index = this.childNodes.indexOf(child);
    if (index !== -1) {
      this.childNodes.splice(index, 1);
      child.parentNode = null;
    }
    return child;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  contains(other) {
    let node = other;
    while (node) {
      if (node === this) return true;
      node = node.parentNode;
    }
    return false;
  }
  get textContent() {
    if (!this.childNodes.length) return this._text || "";
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    this._text = String(value ?? "");
  }
  get innerHTML() {
    return this.textContent;
  }
  set innerHTML(value) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    this._text = "";
    const text = String(value ?? "");
    if (!text) return;
    if (this.tagName === "TEMPLATE") {
      parseSimpleHtml(text, this.content, this.ownerDocument);
    } else {
      this._text = text;
    }
  }
}

class FakeText extends FakeNode {
  constructor(text, ownerDocument) {
    super(3, ownerDocument);
    this.nodeValue = String(text ?? "");
    this._text = this.nodeValue;
  }
  get textContent() {
    return this.nodeValue;
  }
  set textContent(value) {
    this.nodeValue = String(value ?? "");
  }
}

class FakeFragment extends FakeNode {
  constructor(ownerDocument) {
    super(11, ownerDocument);
  }
}

function matchesSimple(element, selector) {
  const part = selector.trim();
  if (!part) return false;
  if (part === "*") return true;
  const tagMatch = /^[a-zA-Z][a-zA-Z0-9_-]*/.exec(part);
  const tag = tagMatch ? tagMatch[0].toUpperCase() : null;
  if (tag && element.tagName !== tag) return false;
  const idMatch = /#([A-Za-z0-9_-]+)/.exec(part);
  if (idMatch && element.id !== idMatch[1]) return false;
  const classMatches = [...part.matchAll(/\.([A-Za-z0-9_-]+)/g)];
  for (const match of classMatches) {
    const classes = String(element.className || "").split(/\s+/);
    if (!classes.includes(match[1])) return false;
  }
  const attrMatches = [...part.matchAll(/\[([^\]=]+)(?:=["']?([^\]"']*)["']?)?\]/g)];
  for (const match of attrMatches) {
    if (!element.hasAttribute(match[1])) return false;
    if (match[2] !== undefined && element.getAttribute(match[1]) !== match[2]) return false;
  }
  return true;
}

function parseSimpleHtml(html, target, doc) {
  const stack = [target];
  const tokenRe = /<[^>]*>|[^<]+/g;
  const voidTags = new Set(["BR", "IMG", "INPUT", "HR", "META", "LINK"]);
  let match;
  while ((match = tokenRe.exec(html))) {
    const token = match[0];
    if (token.startsWith("<!--")) continue;
    if (token.startsWith("</")) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (token.startsWith("<")) {
      const selfClose = /\/>$/.test(token);
      const inner = token.slice(1, selfClose ? -2 : -1).trim();
      const nameMatch = /^([a-zA-Z][a-zA-Z0-9_-]*)/.exec(inner);
      if (!nameMatch) continue;
      const tag = nameMatch[1].toUpperCase();
      const el = doc.createElement(tag.toLowerCase());
      const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let attr;
      let rest = inner.slice(nameMatch[0].length);
      while ((attr = attrRe.exec(rest))) {
        const value = attr[2] ?? attr[3] ?? attr[4] ?? "";
        el.setAttribute(attr[1], value);
      }
      stack[stack.length - 1].appendChild(el);
      if (!selfClose && !voidTags.has(tag)) stack.push(el);
      continue;
    }
    const parent = stack[stack.length - 1];
    parent.appendChild(doc.createTextNode(token));
  }
}

function makeCanvasContext(canvas) {
  const state = {};
  return {
    canvas,
    fillStyle: "#000",
    strokeStyle: "#000",
    font: "10px sans-serif",
    textBaseline: "alphabetic",
    lineWidth: 1,
    globalAlpha: 1,
    save() {
      state.saved = true;
    },
    restore() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    measureText(text) {
      return { width: String(text ?? "").length * 6 };
    },
    drawImage() {},
    drawWindow() {},
    putImageData() {},
    getImageData(x, y, width, height) {
      const w = Math.max(1, Math.trunc(width || 1));
      const h = Math.max(1, Math.trunc(height || 1));
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
  };
}

class FakeElement extends FakeEventTarget {
  constructor(tagName, ownerDocument) {
    super();
    this.nodeType = 1;
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this._text = "";
    this._attributes = new Map();
    this.style = {};
    this.id = "";
    this.className = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.selected = false;
    this._rect = null;
    if (this.tagName === "TEMPLATE") {
      this.content = new FakeFragment(ownerDocument);
    }
    if (this.tagName === "CANVAS") {
      this.width = 300;
      this.height = 150;
      this._ctx = makeCanvasContext(this);
      this._imageDataOverride = null;
    }
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get children() {
    return this.childNodes.filter((node) => node.nodeType === 1);
  }
  get childElementCount() {
    return this.children.length;
  }
  appendChild(child) {
    if (!child) return child;
    if (child.nodeType === 11) {
      for (const node of child.childNodes.slice()) this.appendChild(node);
      return child;
    }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  removeChild(child) {
    const index = this.childNodes.indexOf(child);
    if (index !== -1) {
      this.childNodes.splice(index, 1);
      child.parentNode = null;
    }
    return child;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  contains(other) {
    let node = other;
    while (node) {
      if (node === this) return true;
      node = node.parentNode;
    }
    return false;
  }
  setAttribute(name, value) {
    this._attributes.set(String(name), String(value));
    if (name === "id") this.id = String(value);
    if (name === "class") this.className = String(value);
    if (name === "style") {
      for (const part of String(value).split(";")) {
        const split = part.indexOf(":");
        if (split > 0) this.style[part.slice(0, split).trim()] = part.slice(split + 1).trim();
      }
    }
  }
  getAttribute(name) {
    const key = String(name);
    if (this._attributes.has(key)) return this._attributes.get(key);
    if (key === "id") return this.id;
    if (key === "class") return this.className;
    return null;
  }
  hasAttribute(name) {
    return this._attributes.has(String(name)) || this.getAttribute(name) !== null;
  }
  removeAttribute(name) {
    this._attributes.delete(String(name));
  }
  querySelectorAll(selector) {
    const selectors = String(selector).split(",").map((part) => part.trim()).filter(Boolean);
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (selectors.some((part) => matchesSimple(child, part))) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  getBoundingClientRect() {
    if (this._rect) return this._rect;
    return {
      left: 0,
      top: 0,
      width: Number(this.width) || Number(this.style.width) || 0,
      height: Number(this.height) || Number(this.style.height) || 0,
      right: Number(this.width) || 0,
      bottom: Number(this.height) || 0,
    };
  }
  getContext(kind) {
    return kind === "2d" ? this._ctx : null;
  }
  toDataURL(mime = "image/png") {
    return `data:${mime};base64,ZmFrZQ==`;
  }
  focus() {}
  blur() {}
  get textContent() {
    if (!this.childNodes.length) return this._text || "";
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    this._text = String(value ?? "");
  }
  get innerHTML() {
    return this.textContent;
  }
  set innerHTML(value) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    this._text = "";
    const text = String(value ?? "");
    if (!text) return;
    if (this.tagName === "TEMPLATE") parseSimpleHtml(text, this.content, this.ownerDocument);
    else this._text = text;
  }
}

class FakeDocument extends FakeEventTarget {
  constructor() {
    super();
    this.nodeType = 9;
    this.documentElement = new FakeElement("html", this);
    this.head = new FakeElement("head", this);
    this.body = new FakeElement("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.visibilityState = "visible";
    this.hidden = false;
    this.fullscreenElement = null;
    this.baseURI = "https://example.test/";
  }
  createElement(tag) {
    return new FakeElement(tag, this);
  }
  createDocumentFragment() {
    return new FakeFragment(this);
  }
  createTextNode(text) {
    return new FakeText(text, this);
  }
  getElementById(id) {
    const wanted = String(id);
    let found = null;
    const walk = (node) => {
      if (found) return;
      if (node.nodeType === 1 && node.id === wanted) {
        found = node;
        return;
      }
      for (const child of node.childNodes || []) walk(child);
    };
    walk(this.documentElement);
    return found;
  }
  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  getAnimations() {
    return [];
  }
}

class FakeObserver {
  constructor(callback) {
    this.callback = callback;
    this.targets = [];
  }
  observe(target) {
    if (!this.targets.includes(target)) this.targets.push(target);
  }
  unobserve(target) {
    this.targets = this.targets.filter((item) => item !== target);
  }
  disconnect() {
    this.targets = [];
  }
  trigger() {
    if (this.callback) this.callback([], this);
  }
}

function createFakeCrypto() {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const toBytes = (value) => {
    if (value instanceof Uint8Array) return value;
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    return encoder.encode(String(value ?? ""));
  };
  const keySalt = (key) => {
    if (!key || !key._salt) return new Uint8Array(8).fill(1);
    const salt = key._salt;
    const raw = key._raw || new Uint8Array(0);
    const out = new Uint8Array(salt.length + Math.max(1, raw.length));
    for (let i = 0; i < out.length; i++) {
      out[i] = (salt[i % salt.length] || 0) ^ (raw.length ? raw[i % raw.length] : 0);
    }
    return out;
  };
  const xorBytes = (bytes, salt) => {
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ salt[i % salt.length];
    return out;
  };
  return {
    subtle: {
      async digest(_algorithm, data) {
        const bytes = toBytes(data);
        const out = new Uint8Array(32);
        for (let i = 0; i < bytes.length; i++) out[i % 32] = (out[i % 32] + bytes[i]) & 255;
        return out.buffer;
      },
      async importKey(_format, keyData) {
        return { _raw: toBytes(keyData) };
      },
      async deriveKey(params, baseKey) {
        return { _salt: toBytes(params.salt), _raw: baseKey._raw || new Uint8Array(0), _iterations: params.iterations };
      },
      async encrypt(_params, key, data) {
        return xorBytes(toBytes(data), keySalt(key)).buffer;
      },
      async decrypt(_params, key, data) {
        return xorBytes(toBytes(data), keySalt(key)).buffer;
      },
    },
    getRandomValues(array) {
      for (let i = 0; i < array.length; i++) array[i] = (i * 37 + 11) & 255;
      return array;
    },
    randomUUID() {
      return "00000000-0000-4000-8000-000000000000";
    },
    _encoder: encoder,
    _decoder: decoder,
  };
}

export function createSandbox(options = {}) {
  const dom = options.dom === false ? null : new FakeDocument();
  const generated = options.createGlobals ? options.createGlobals(dom) : {};
  const eventBus = new Map();
  const listenersOnWindow = [];
  const startHatsCalls = [];
  const rafQueue = new Map();
  const timers = [];
  let rafId = 0;
  let timerId = 0;
  const sandbox = {};
  const addScratchListener = (event, fn) => {
    let list = eventBus.get(event);
    if (!list) {
      list = [];
      eventBus.set(event, list);
    }
    if (!list.includes(fn)) list.push(fn);
  };
  const removeScratchListener = (event, fn) => {
    const list = eventBus.get(event);
    if (!list) return;
    const index = list.indexOf(fn);
    if (index !== -1) list.splice(index, 1);
  };
  const emitScratch = (event, ...args) => {
    for (const fn of (eventBus.get(event) || []).slice()) {
      try {
        fn(...args);
      } catch {
        // ignore listeners in tests
      }
    }
  };

  const runtime = {
    targets: [],
    stageWidth: 480,
    stageHeight: 360,
    currentStepTime: 1000 / 30,
    threads: [],
    storage: { DataFormat: { WAV: "wav", MP3: "mp3" } },
    sequencer: { activeThread: null, stepThread() {} },
    compilerOptions: { enabled: false },
    extensionManager: { refreshBlocks() {}, _loadedExtensions: new Map() },
    on: addScratchListener,
    off: removeScratchListener,
    emit: emitScratch,
    startHats(name) {
      startHatsCalls.push(String(name));
    },
    getTargetForStage() {
      return runtime.targets.find((target) => target.isStage) || null;
    },
    getEditingTarget() {
      return runtime.targets.find((target) => target.isStage) || runtime.targets[0] || null;
    },
    getTargetById(id) {
      return runtime.targets.find((target) => target.id === String(id)) || null;
    },
    getSpriteTargetByName(name) {
      return runtime.targets.find((target) => target.sprite && target.sprite.name === String(name)) || null;
    },
    requestRedraw() {},
  };
  const stageTarget = {
    id: "stage",
    drawableID: 0,
    isStage: true,
    isOriginal: true,
    x: 0,
    y: 0,
    effects: {},
    variables: {},
    lists: {},
    blocks: {
      getBlock() {
        return null;
      },
      getBranch() {
        return null;
      },
      getNextBlock() {
        return null;
      },
      getProcedureDefinition() {
        return null;
      },
      getProcedureParamNamesAndIds() {
        return [];
      },
      getProcedureParamNamesIdsAndDefaults() {
        return [];
      },
      getTopLevelScript() {
        return null;
      },
      resetCache() {},
      _addScript() {},
      createBlock() {},
      getBlock() {
        return null;
      },
    },
    sprite: { name: "Stage", costumes: [], sounds: [], clones: [] },
  };
  runtime.targets.push(stageTarget);
  const renderer = options.renderer || {
    canvas: dom ? dom.createElement("canvas") : null,
    _allDrawables: [],
    _drawList: [],
    _visibleDrawList: [],
    _touchingBounds() {
      return { left: -10, right: 10, bottom: -10, top: 10, width: 20, height: 20 };
    },
    _candidatesTouching() {
      return [];
    },
    addOverlay() {},
    removeOverlay() {},
    overlayContainer: null,
  };
  const vm = {
    runtime,
    renderer,
    editingTarget: stageTarget,
    extensionManager: runtime.extensionManager,
    exportSprite: async () => new ArrayBuffer(0),
    addSprite: async () => {},
    loadProject: async () => {},
    deleteSprite: () => {},
    toJSON: () => JSON.stringify({ targets: [] }),
  };
  runtime.extensionManager = vm.extensionManager;
  const baselineDefaults = {
    innerWidth: 1280,
    innerHeight: 720,
    outerWidth: 1280,
    outerHeight: 800,
    devicePixelRatio: 1,
    navigator: {
      language: "en-US",
      languages: ["en-US", "en"],
      platform: "test",
      userAgent: "test-agent",
      hardwareConcurrency: 4,
      deviceMemory: 8,
      maxTouchPoints: 0,
      onLine: true,
      connection: { effectiveType: "4g", downlink: 10, rtt: 50, saveData: false },
      storage: null,
    },
    screen: {
      width: 1920,
      height: 1080,
      availWidth: 1920,
      availHeight: 1040,
      colorDepth: 24,
      orientation: { type: "landscape-primary" },
    },
    Intl,
    matchMedia(query) {
      return { matches: false, media: query };
    },
  };
  Object.assign(sandbox, baselineDefaults, options.globals || {});

  Object.assign(sandbox, {
    console,
    setTimeout(fn, ms, ...args) {
      timerId += 1;
      const id = timerId;
      const handle = setTimeout(() => {
        timers.splice(timers.indexOf(handle), 1);
        fn(...args);
      }, ms);
      timers.push(handle);
      return id;
    },
    clearTimeout(id) {
      // Node timer handles are removed at shutdown; tests use short delays.
    },
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    Blob,
    File: globalThis.File || class FakeFile {},
    FileReader: globalThis.FileReader || class FakeFileReader {},
    AbortController,
    AbortSignal,
    Request: globalThis.Request,
    Response: globalThis.Response,
    Headers: globalThis.Headers,
    ReadableStream: globalThis.ReadableStream,
    DecompressionStream: globalThis.DecompressionStream,
    CompressionStream: globalThis.CompressionStream,
    structuredClone,
    atob,
    btoa,
    crypto: options.crypto || createFakeCrypto(),
    location: { origin: "https://example.test", href: "https://example.test/", host: "example.test", hostname: "example.test", protocol: "https:" },
    navigator: sandbox.navigator,
    document: dom,
    ResizeObserver: FakeObserver,
    MutationObserver: FakeObserver,
    IntersectionObserver: FakeObserver,
    requestAnimationFrame(cb) {
      rafId += 1;
      rafQueue.set(rafId, cb);
      return rafId;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
    },
    localStorage: {
      _store: new Map(),
      getItem(key) {
        return this._store.has(String(key)) ? this._store.get(String(key)) : null;
      },
      setItem(key, value) {
        this._store.set(String(key), String(value));
      },
      removeItem(key) {
        this._store.delete(String(key));
      },
      clear() {
        this._store.clear();
      },
    },
    ...generated,
    ...(options.globals || {}),
  });
  const windowListeners = new Map();
  sandbox.addEventListener = (type, fn, opts) => {
    if (typeof fn !== "function") return;
    const capture = typeof opts === "boolean" ? opts : Boolean(opts && opts.capture);
    const key = type + (capture ? ":capture" : "");
    let list = windowListeners.get(key);
    if (!list) {
      list = [];
      windowListeners.set(key, list);
    }
    if (!list.includes(fn)) list.push(fn);
  };
  sandbox.removeEventListener = (type, fn, opts) => {
    const capture = typeof opts === "boolean" ? opts : Boolean(opts && opts.capture);
    const key = type + (capture ? ":capture" : "");
    const list = windowListeners.get(key);
    if (!list) return;
    const index = list.indexOf(fn);
    if (index !== -1) list.splice(index, 1);
  };
  sandbox.dispatchEvent = (event) => {
    const type = typeof event === "string" ? event : event.type;
    for (const capture of [true, false]) {
      const key = type + (capture ? ":capture" : "");
      for (const fn of (windowListeners.get(key) || []).slice()) {
        try {
          fn.call(sandbox, event);
        } catch {
          // ignore
        }
      }
    }
    return true;
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const Scratch = {
    Cast: {
      toNumber(value) {
        if (typeof value === "number") return value;
        if (typeof value === "boolean") return value ? 1 : 0;
        const n = Number(value);
        return Number.isNaN(n) ? 0 : n;
      },
      toString(value) {
        if (typeof value === "string") return value;
        if (value === null || value === undefined) return "";
        if (typeof value === "boolean") return value ? "true" : "false";
        return String(value);
      },
      toBoolean(value) {
        if (typeof value === "boolean") return value;
        if (typeof value === "number") return value !== 0;
        if (typeof value === "string") return value.length > 0;
        return Boolean(value);
      },
    },
    vm,
    extensions: {
      unsandboxed: true,
      register(extension) {
        sandbox.__registered = extension;
      },
    },
    fetch: options.fetch || (async () => ({ ok: false, status: 0 })),
    BlockType: {
      LABEL: "label",
      COMMAND: "command",
      REPORTER: "reporter",
      BOOLEAN: "boolean",
      BUTTON: "button",
      CBLOCK: "cblock",
    },
    ArgumentType: {
      STRING: "string",
      NUMBER: "number",
      BOOLEAN: "boolean",
      COLOR: "color",
    },
  };
  sandbox.Scratch = Scratch;
  sandbox.scratch = Scratch;
  sandbox.__runtime = runtime;
  sandbox.__stageTarget = stageTarget;
  sandbox.__vm = vm;
  sandbox.__renderer = renderer;
  sandbox.__startHatsCalls = startHatsCalls;
  sandbox.__rafQueue = rafQueue;
  sandbox.__timers = timers;
  sandbox.__flushRaf = () => {
    const entries = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of entries) cb(performance.now());
  };
  sandbox.__emit = emitScratch;

  if (typeof options.configure === "function") {
    options.configure({ runtime, vm, renderer, dom, Scratch, sandbox });
  }
  const context = nodeVm.createContext(sandbox);
  return {
    context,
    sandbox,
    Scratch,
    runtime,
    vm,
    renderer,
    dom,
    window: sandbox,
    startHatsCalls,
    flushRaf: sandbox.__flushRaf,
    emit: emitScratch,
    close() {
      for (const handle of timers) clearTimeout(handle);
      if (dom) {
        // No active observers to clean beyond timers.
      }
    },
  };
}

export function extensionFile(name) {
  if (name === "MoreMaths") return `${root}dist/moremaths.js`;
  if (name === "CommentBlocks") return `${root}dist/commentblocks.js`;
  if (name === "BrowserData") return `${root}BrowserData/browserData-0.1.3.js`;
  return `${root}${name}/dist/extension.js`;
}

export async function loadExtension(name, options = {}) {
  const env = createSandbox(options);
  // Node build output for TerminalBridge embeds its server source and can be
  // loaded without Node imports.
  const code = fs.readFileSync(extensionFile(name), "utf8");
  let importModuleDynamically = options.importModuleDynamically;
  if (!importModuleDynamically && options.syntheticModules) {
    importModuleDynamically = async (specifier) => {
      const exportsObj =
        options.syntheticModules[specifier] || options.syntheticModules["*"];
      if (!exportsObj) throw new Error(`no synthetic module for ${specifier}`);
      const names = Object.keys(exportsObj);
      const mod = new nodeVm.SyntheticModule(
        names,
        function initialize() {
          for (const key of names) this.setExport(key, exportsObj[key]);
        },
        { context: env.context },
      );
      await mod.link(() => {});
      await mod.evaluate();
      return mod;
    };
  }
  nodeVm.runInContext(code, env.context, {
    filename: `${name}.js`,
    ...(importModuleDynamically ? { importModuleDynamically } : {}),
  });
  const instance = env.sandbox.__registered;
  if (!instance) throw new Error(`${name} did not register`);
  return { ...env, instance };
}

export function createFakeCanvas(width, height) {
  const doc = new FakeDocument();
  const canvas = doc.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export { FakeDocument, FakeElement };
