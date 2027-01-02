export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Drive VFS must run unsandboxed");
  }

  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) {
    throw new Error("Drive VFS requires Web Crypto");
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const prefixes = new Set(["!", "@", "~", "$", "&"]);
  const lockMarker = "drivevfs-lock-check-v1";
  const nodes = new Map();
  const childrenByParent = new Map(); // parent path -> Set of direct child paths
  const auth = new Map();
  let keyCache = new WeakMap();
  let storageMode = "memory";

  const now = () => Date.now();
  const resetKeyCache = () => {
    keyCache = new WeakMap();
  };

  const toBase64 = (bytes) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };

  const fromBase64 = (text) => {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  };

  const shortHash = (bytes) => toBase64(bytes).replace(/[+/=]/g, "").slice(0, 12);

  const kdfIterations = 600000;

  const passwordDigest = async (password) =>
    new Uint8Array(await subtle.digest("SHA-256", encoder.encode(String(password))));

  const deriveLockKey = async (password, saltText, iterations) => {
    const base = await subtle.importKey("raw", encoder.encode(String(password)), "PBKDF2", false, [
      "deriveKey",
    ]);
    return subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: fromBase64(saltText),
        iterations,
        hash: "SHA-256",
      },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  };

  const makeSalt = () => toBase64(globalThis.crypto.getRandomValues(new Uint8Array(16)));

  const ownerId = async (password) => shortHash(await passwordDigest(password));

  const encryptText = async (text, key) => {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const cipher = await subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(String(text)));
    return { iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
  };

  const decryptText = async (payload, key) => {
    const plain = await subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(payload.iv) },
      key,
      fromBase64(payload.data),
    );
    return decoder.decode(plain);
  };

  const verifyKey = async (lock, key) => {
    try {
      return (await decryptText(lock.check, key)) === lockMarker;
    } catch {
      return false;
    }
  };

  const unlockKey = (lock) => {
    if (keyCache.has(lock)) return keyCache.get(lock);
    let found = null;
    for (const entry of auth.values()) {
      const key = entry.keys.get(lock);
      if (key) {
        found = key;
        break;
      }
    }
    keyCache.set(lock, found);
    return found;
  };

  const NORMALIZE_CACHE_MAX = 1024;
  const normalizeCache = new Map();
  const normalizePath = (input) => {
    const cacheable = typeof input === "string";
    if (cacheable) {
      const hit = normalizeCache.get(input);
      if (hit !== undefined) return hit;
    }
    let text = String(input ?? "").trim();
    if (text.indexOf("\\") !== -1) text = text.replace(/\\/g, "/");
    let result;
    if (!text) {
      result = "";
    } else {
      if (!prefixes.has(text[0])) {
        text = "!" + (text.startsWith("/") ? "" : "/") + text;
      }
      const prefix = text[0];
      const parts = text.slice(1).split("/");
      const out = [];
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part || part === ".") continue;
        if (part === "..") {
          out.pop();
          continue;
        }
        out.push(part);
      }
      result = prefix + (out.length ? "/" + out.join("/") : "");
    }
    if (cacheable) {
      if (normalizeCache.size >= NORMALIZE_CACHE_MAX) {
        normalizeCache.delete(normalizeCache.keys().next().value);
      }
      normalizeCache.set(input, result);
    }
    return result;
  };

  const parentPath = (path) => {
    if (!path || path.length <= 1) return "";
    const cut = path.lastIndexOf("/");
    return cut <= 0 ? path[0] : path.slice(0, cut);
  };

  const nameOf = (path) => {
    if (!path) return "";
    const cut = path.lastIndexOf("/");
    return cut < 0 ? path : path.slice(cut + 1);
  };

  const resolveMount = (path) => {
    if (!path || (path[0] !== "@" && path[0] !== "~")) return path;
    const parts = path.slice(1).split("/").filter(Boolean);
    if (!parts.length) return path;
    const mount = nodes.get("@/" + parts[0]);
    if (!mount || mount.type !== "mount" || !mount.source) return path;
    if (path[0] === "@" && parts.length === 1) return path;
    const rest = parts.slice(1);
    const source = normalizePath(mount.source);
    return normalizePath(source + (rest.length ? "/" + rest.join("/") : ""));
  };

  const resolvePath = (input) => {
    let path = normalizePath(input);
    if (!path || (path[0] !== "@" && path[0] !== "~")) return path;
    const seen = new Set();
    while (path && !seen.has(path)) {
      seen.add(path);
      const next = resolveMount(path);
      if (next === path) return path;
      path = next;
    }
    return path;
  };

  const bareName = (value) =>
    String(value ?? "")
      .replace(/^[!@~$&]\/?/, "")
      .replace(/^\/+/, "")
      .trim();

  const createNode = (path, type, extra = {}) => ({
    path,
    type,
    name: nameOf(path),
    text: "",
    enc: null,
    created: now(),
    edited: now(),
    count: 0,
    size: 0,
    lock: null,
    target: "",
    source: "",
    ...extra,
  });

  const addNode = (path, node) => {
    nodes.set(path, node);
    const parent = parentPath(path);
    let children = childrenByParent.get(parent);
    if (!children) {
      children = new Set();
      childrenByParent.set(parent, children);
    }
    children.add(path);
  };

  const removePath = (path) => {
    if (!nodes.delete(path)) return;
    const parent = parentPath(path);
    const children = childrenByParent.get(parent);
    if (!children) return;
    children.delete(path);
    if (children.size === 0) childrenByParent.delete(parent);
  };

  const ensureNode = (path, type, extra = {}) => {
    const existing = nodes.get(path);
    if (existing) return existing;
    const parts = path.slice(1).split("/").filter(Boolean);
    let current = path[0];
    for (let i = 0; i < parts.length - 1; i += 1) {
      current += "/" + parts[i];
      if (!nodes.has(current)) {
        addNode(current, createNode(current, "folder"));
      }
    }
    const node = createNode(path, type, extra);
    addNode(path, node);
    return node;
  };

  const findLock = (node) => {
    let current = node;
    while (current) {
      if (current.lock) return { lock: current.lock, node: current };
      const parent = parentPath(current.path);
      if (!parent || parent.length <= 1) break;
      current = nodes.get(parent);
    }
    return null;
  };

  const access = async (input, need) => {
    const original = normalizePath(input);
    const path = resolvePath(original);
    const node = nodes.get(path);
    if (!node) throw new Error("path not found");
    const found = findLock(node);
    if (!found) return { path, original, node, key: null, mode: "none" };
    const key = unlockKey(found.lock);
    if (!key) {
      if (found.lock.mode === "full") throw new Error("path not found");
      throw new Error("locked: authenticate first");
    }
    if (need === "read" && found.lock.mode === "edit") {
      throw new Error("locked: read denied");
    }
    if (need === "write" && found.lock.mode === "see") {
      throw new Error("locked: edit denied");
    }
    return { path, original, node, key, mode: found.lock.mode };
  };

  const readText = async (node, key) => {
    if (!node.enc) return node.text || "";
    if (key) return decryptText(node.enc, key);
    const found = findLock(node);
    const fallback = found ? unlockKey(found.lock) : null;
    if (!fallback) throw new Error("locked: authenticate first");
    return decryptText(node.enc, fallback);
  };

  const listChildren = async (path, displayPath = path) => {
    const result = [];
    const children = childrenByParent.get(path);
    if (children) {
      for (const childPath of children) {
        const node = nodes.get(childPath);
        if (!node) continue;
        const found = findLock(node);
        const key = found ? unlockKey(found.lock) : null;
        if (found && found.lock.mode === "full" && !key) continue;
        const rel = childPath === path ? "" : childPath.slice(path.length + 1);
        result.push({
          name: node.name,
          path: displayPath + (rel ? "/" + rel : ""),
          type: node.type,
          size: node.size,
          created: new Date(node.created).toISOString(),
          edited: new Date(node.edited).toISOString(),
          count: node.count,
          locked: found ? found.lock.mode : "none",
          owner: found ? found.lock.owner : "",
        });
      }
    }
    result.sort((a, b) => a.name.localeCompare(b.name));
    return result;
  };

  const descendants = (path) => {
    const list = [];
    const root = nodes.get(path);
    if (root) list.push(root);
    const queue = [path];
    for (let head = 0; head < queue.length; head++) {
      const children = childrenByParent.get(queue[head]);
      if (!children) continue;
      for (const childPath of children) {
        const node = nodes.get(childPath);
        if (node) list.push(node);
        queue.push(childPath);
      }
    }
    return list;
  };

  const encryptSubtree = async (root, key, oldKey) => {
    for (const node of descendants(root.path)) {
      if (node.type !== "file") continue;
      const found = findLock(node);
      if (!found || found.node.path !== root.path) continue;
      let text = node.text || "";
      if (node.enc) {
        if (!oldKey) throw new Error("locked: authenticate first");
        text = await decryptText(node.enc, oldKey);
      }
      node.size = text.length;
      node.enc = await encryptText(text, key);
      node.text = "";
    }
  };

  const decryptSubtree = async (root, key) => {
    for (const node of descendants(root.path)) {
      if (node.type !== "file") continue;
      const found = findLock(node);
      if (!found || found.node.path !== root.path) continue;
      if (!node.enc) continue;
      node.text = await decryptText(node.enc, key);
      node.size = node.text.length;
      node.enc = null;
    }
  };

  const makeNode = async (args) => {
    const type = String(args.TYPE || "folder");
    const pathArg = String(args.PATH ?? "").trim();
    const nameArg = String(args.NAME ?? "").trim();
    let path = "";
    let target = "";
    let source = "";

    if (type === "drive") {
      path = normalizePath(nameArg || pathArg);
    } else if (type === "mount" || type === "vfs") {
      const mountName = bareName(nameArg);
      if (!mountName) throw new Error("mount name required");
      path = normalizePath((type === "mount" ? "@/" : "&/") + mountName);
      source = String(pathArg ?? "").trim();
      if (!source) throw new Error("source required");
      if (type === "mount") {
        source = normalizePath(source);
        if (source[0] !== "!" && source[0] !== "&") {
          throw new Error("mount source must be a drive or vfs");
        }
        if (!nodes.has(resolvePath(source))) throw new Error("mount source not found");
      }
    } else if (type === "link") {
      const linkName = bareName(nameArg);
      if (!linkName) throw new Error("link name required");
      path = normalizePath("$/" + linkName);
      target = pathArg;
    } else {
      path = normalizePath(pathArg || nameArg);
    }

    path = resolvePath(path);
    if (!path || path.length <= 1) throw new Error("path required");
    if (nodes.has(path)) throw new Error("path already exists");

    let ancestor = parentPath(path);
    while (ancestor && ancestor.length > 1 && !nodes.has(ancestor)) {
      ancestor = parentPath(ancestor);
    }
    if (ancestor && ancestor.length > 1 && nodes.has(ancestor)) {
      await access(ancestor, "write");
    }

    ensureNode(path, type, { target, source });
    return "";
  };

  const editNode = async (args) => {
    const path = resolvePath(args.PATH);
    const data = String(args.DATA ?? "");
    const { node, key } = await access(path, "write");
    if (node.type !== "file") throw new Error("edit only works on files");

    if (findLock(node)) {
      if (!key) throw new Error("locked: authenticate first");
      node.enc = await encryptText(data, key);
      node.text = "";
    } else {
      node.enc = null;
      node.text = data;
    }

    node.size = data.length;
    node.count += 1;
    node.edited = now();
    return "";
  };

  const removeNode = async (args) => {
    const path = resolvePath(args.PATH);
    if (!path || path.length <= 1) throw new Error("cannot remove root");
    const targets = descendants(path);
    await access(path, "write");

    for (const item of targets) {
      const found = findLock(item);
      if (!found || found.node.path === path) continue;
      const key = unlockKey(found.lock);
      if (!key) {
        if (found.lock.mode === "full") throw new Error("path not found");
        throw new Error("locked: authenticate first");
      }
      if (found.lock.mode === "see") throw new Error("locked: edit denied");
    }

    for (const item of targets) removePath(item.path);
    resetKeyCache();
    return "";
  };

  const lockNode = async (args) => {
    const path = resolvePath(args.PATH);
    const mode = String(args.MODE || "full");
    const password = String(args.PASSWORD ?? "");
    if (!path || path.length <= 1) throw new Error("cannot lock root");
    const node = nodes.get(path);
    if (!node) throw new Error("path not found");

    if (mode === "none") {
      if (!node.lock) return "";
      let key = unlockKey(node.lock);
      if (!key && password) {
        const candidate = await deriveLockKey(
          password,
          node.lock.salt,
          Number(node.lock.iterations) || kdfIterations,
        );
        if (await verifyKey(node.lock, candidate)) key = candidate;
      }
      if (!key) throw new Error("wrong password");

      const parent = nodes.get(parentPath(path));
      const parentLock = parent ? findLock(parent) : null;
      let parentKey = null;
      if (parentLock) {
        parentKey = (await access(parent.path, "write")).key;
      }

      await decryptSubtree(node, key);
      node.lock = null;
      resetKeyCache();
      if (parentKey) await encryptSubtree(node, parentKey, null);
      return "";
    }

    if (!password) throw new Error("password required");
    const salt = makeSalt();
    const iterations = kdfIterations;
    const key = await deriveLockKey(password, salt, iterations);
    const oldLock = node.lock;
    let oldKey = null;

    if (oldLock) {
      oldKey = unlockKey(oldLock);
      if (!oldKey) {
        const candidate = await deriveLockKey(
          password,
          oldLock.salt,
          Number(oldLock.iterations) || kdfIterations,
        );
        if (await verifyKey(oldLock, candidate)) oldKey = candidate;
      }
      if (!oldKey) throw new Error("wrong password");
    } else {
      let ancestor = parentPath(path);
      while (ancestor && ancestor.length > 1 && !nodes.has(ancestor)) {
        ancestor = parentPath(ancestor);
      }
      if (ancestor && ancestor.length > 1 && nodes.has(ancestor)) {
        const parentAccess = await access(ancestor, "write");
        oldKey = parentAccess.key;
      }
    }

    node.lock = {
      mode,
      kdf: "PBKDF2-SHA256",
      salt,
      iterations,
      check: await encryptText(lockMarker, key),
      owner: await ownerId(password),
      created: now(),
      edited: now(),
    };
    resetKeyCache();
    await encryptSubtree(node, key, oldKey);
    return "";
  };

  const authenticateUser = async (args) => {
    const password = String(args.PASSWORD ?? "");
    if (!password) throw new Error("password required");
    const keys = new Map();
    let hasLocks = false;

    for (const node of nodes.values()) {
      if (!node.lock) continue;
      hasLocks = true;
      const key = await deriveLockKey(
        password,
        node.lock.salt || "",
        Number(node.lock.iterations) || kdfIterations,
      );
      if (await verifyKey(node.lock, key)) keys.set(node.lock, key);
    }

    if (hasLocks && keys.size === 0) return "";
    const authid =
      "auth_" + shortHash(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    auth.set(authid, { keys, owner: await ownerId(password) });
    resetKeyCache();
    return authid;
  };

  const deauthUser = (args) => {
    auth.delete(String(args.AUTHID ?? ""));
    resetKeyCache();
    return "";
  };

  const readNode = async (args) => {
    const field = String(args.FIELD || "content");
    const { node, key, path, original } = await access(args.PATH, "read");

    if (field === "content" || field === "data") {
      if (node.type === "file") return readText(node, key);
      if (node.type === "link") return node.target || "";
      return JSON.stringify(await listChildren(path, original));
    }
    if (field === "children") return JSON.stringify(await listChildren(path, original));
    if (field === "created") return new Date(node.created).toISOString();
    if (field === "edited") return new Date(node.edited).toISOString();
    if (field === "count") return node.count;
    if (field === "size") return node.size;
    if (field === "type") return node.type;
    if (field === "name") return node.name;
    if (field === "path") return original;
    if (field === "target") return node.target || node.source || "";
    if (field === "owner") {
      const found = findLock(node);
      return found ? found.lock.owner : "";
    }
    if (field === "locked") {
      const found = findLock(node);
      return found ? found.lock.mode : "none";
    }
    return "";
  };

  const chooseStorage = (args) => {
    storageMode = String(args.MODE || "memory");
    return "";
  };

  const exportData = () =>
    JSON.stringify({
      format: "drivevfs",
      version: 1,
      storage: storageMode,
      nodes: Array.from(nodes.values()).map((node) => ({
        path: node.path,
        type: node.type,
        name: node.name,
        text: node.text,
        enc: node.enc,
        created: node.created,
        edited: node.edited,
        count: node.count,
        size: node.size,
        lock: node.lock,
        target: node.target,
        source: node.source,
      })),
    });

  const importData = (input) => {
    let data;
    try {
      data = JSON.parse(String(input ?? ""));
    } catch {
      throw new Error("invalid import data");
    }
    if (!data || data.format !== "drivevfs" || !Array.isArray(data.nodes)) {
      throw new Error("invalid Drive VFS export");
    }

    nodes.clear();
    childrenByParent.clear();
    auth.clear();
    resetKeyCache();

    for (const raw of data.nodes) {
      if (!raw || typeof raw.path !== "string" || !raw.path) continue;
      const path = normalizePath(raw.path);
      if (!path || path.length <= 1) continue;
      const node = createNode(path, String(raw.type || "folder"), {
        target: String(raw.target || ""),
        source: String(raw.source || ""),
      });
      if (typeof raw.name === "string" && raw.name) node.name = raw.name;
      if (typeof raw.text === "string") node.text = raw.text;
      node.enc =
        raw.enc && typeof raw.enc.iv === "string" && typeof raw.enc.data === "string"
          ? { iv: raw.enc.iv, data: raw.enc.data }
          : null;
      node.created = Number(raw.created) || node.created;
      node.edited = Number(raw.edited) || node.edited;
      node.count = Number(raw.count) || 0;
      node.size = Number(raw.size) || 0;
      node.lock =
        raw.lock && typeof raw.lock === "object"
          ? {
              mode: String(raw.lock.mode || "full"),
              kdf: String(raw.lock.kdf || "PBKDF2-SHA256"),
              salt: String(raw.lock.salt || ""),
              iterations: Number(raw.lock.iterations) || kdfIterations,
              check:
                raw.lock.check &&
                typeof raw.lock.check.iv === "string" &&
                typeof raw.lock.check.data === "string"
                  ? { iv: raw.lock.check.iv, data: raw.lock.check.data }
                  : null,
              owner: String(raw.lock.owner || ""),
              created: Number(raw.lock.created) || node.created,
              edited: Number(raw.lock.edited) || node.created,
            }
          : null;
      addNode(path, node);
    }

    if (typeof data.storage === "string") storageMode = data.storage;
    return "";
  };
}
