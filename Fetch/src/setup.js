export function setup() {
  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Fetch must run unsandboxed");
  }

  const fetchImpl =
    Scratch.fetch ||
    (typeof window !== "undefined" && window.fetch ? window.fetch.bind(window) : null);

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();

  const defaults = {
    method: "GET",
    mode: "cors",
    credentials: "same-origin",
    cache: "default",
    redirect: "follow",
    referrerPolicy: "strict-origin-when-cross-origin",
    timeout: 0,
    retries: 0,
    maxResponseMB: 256,
  };

  const defaultHeaders = new Map();
  const activeRequests = new Set();

  let lastResponse = {
    status: 0,
    statusText: "",
    ok: false,
    url: "",
    redirected: false,
    type: "",
    headers: {},
    buffer: null,
    text: "",
    time: 0,
    error: "",
  };

  const toText = (value) => (value === undefined || value === null ? "" : String(value));

  const toNumber = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  };

  const parseHeaders = (input) => {
    if (input === undefined || input === null) return {};
    if (typeof input === "string") {
      const text = input.trim();
      if (!text) return {};
      if (text.startsWith("{")) {
        try {
          return parseHeaders(JSON.parse(text));
        } catch {
          return {};
        }
      }
      const out = {};
      for (const line of text.split(/\r?\n/)) {
        const split = line.indexOf(":");
        if (split <= 0) continue;
        out[line.slice(0, split).trim()] = line.slice(split + 1).trim();
      }
      return out;
    }
    if (Array.isArray(input)) {
      const out = {};
      for (const pair of input) {
        if (Array.isArray(pair) && pair.length >= 2) {
          out[toText(pair[0])] = toText(pair[1]);
        }
      }
      return out;
    }
    if (typeof input === "object") {
      const out = {};
      for (const [key, value] of Object.entries(input)) {
        if (value === undefined || value === null) continue;
        out[toText(key)] = toText(value);
      }
      return out;
    }
    return {};
  };

  const readResponseHeaders = (headers) => {
    const out = {};
    if (!headers) return out;
    if (typeof headers.forEach === "function") {
      headers.forEach((value, key) => {
        out[toText(key)] = toText(value);
      });
    } else {
      Object.assign(out, parseHeaders(headers));
    }
    return out;
  };

  const getHeader = (headers, name) => {
    if (!headers) return "";
    const wanted = toText(name).trim().toLowerCase();
    if (!wanted) return "";
    for (const key in headers) {
      if (key.toLowerCase() === wanted) return headers[key];
    }
    return "";
  };

  const mergeHeaders = (extra) => {
    const out = {};
    for (const [key, value] of defaultHeaders) out[key] = value;
    const parsed = parseHeaders(extra);
    for (const name in parsed) {
      const wanted = name.toLowerCase();
      for (const key in out) {
        if (key.toLowerCase() === wanted) delete out[key];
      }
      out[name] = parsed[name];
    }
    return out;
  };

  const bytesToBase64 = (bytes) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };

  const base64ToBytes = (text) => {
    const binary = atob(toText(text).replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  const bytesToText = (bytes) => {
    try {
      return textDecoder.decode(bytes);
    } catch {
      return "";
    }
  };

  const readAsDataURL = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  const saveBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = toText(filename) || "download";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const pathCache = new Map();
  const getPath = (value, path) => {
    const raw = toText(path);
    let parts = pathCache.get(raw);
    if (!parts) {
      parts = raw
        .replace(/\[["']?([^\]"']+)["']?\]/g, ".$1")
        .split(".")
        .map((part) => part.trim())
        .filter(Boolean);
      if (pathCache.size > 500) pathCache.clear();
      pathCache.set(raw, parts);
    }
    let current = value;
    for (const part of parts) {
      if (current === undefined || current === null) return "";
      current = current[part];
    }
    if (current === undefined || current === null) return "";
    return typeof current === "object" ? JSON.stringify(current) : current;
  };

  const IDEMPOTENT_METHODS = new Set(["GET", "HEAD", "PUT", "DELETE", "OPTIONS", "TRACE"]);

  const abortError = () => {
    const error = new Error("request aborted");
    error.name = "AbortError";
    return error;
  };

  const watchAbort = (controller) => {
    if (!controller || !controller.signal) return { promise: null, cleanup() {} };
    let rejectAbort;
    const promise = new Promise((_, reject) => {
      rejectAbort = reject;
    });
    // Keep the rejection observed even if it wins before a race attaches.
    promise.catch(() => {});
    const signal = controller.signal;
    const onAbort = () => rejectAbort(abortError());
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    return {
      promise,
      cleanup() {
        signal.removeEventListener("abort", onAbort);
      },
    };
  };

  const raceAbort = (promise, watcher) =>
    watcher.promise ? Promise.race([promise, watcher.promise]) : promise;

  const readBodyBuffer = async (response, watcher, limitBytes) => {
    const headers = readResponseHeaders(response.headers);
    const declared = Number(getHeader(headers, "content-length"));
    if (Number.isFinite(declared) && declared > limitBytes) {
      try {
        if (response.body && typeof response.body.cancel === "function") {
          await response.body.cancel();
        }
      } catch {
        // ignore cancellation failures
      }
      const error = new Error(`response is larger than the ${limitBytes} byte limit`);
      error._noRetry = true;
      throw error;
    }
    const body = response.body;
    if (body && typeof body.getReader === "function") {
      const reader = body.getReader();
      const chunks = [];
      let total = 0;
      try {
        for (;;) {
          const result = await raceAbort(reader.read(), watcher);
          if (result.done) break;
          const chunk = result.value;
          if (!chunk || !chunk.byteLength) continue;
          total += chunk.byteLength;
          if (total > limitBytes) {
            try {
              await reader.cancel();
            } catch {
              // ignore cancellation failures
            }
            const error = new Error(
              `response is larger than the ${limitBytes} byte limit`,
            );
            error._noRetry = true;
            throw error;
          }
          chunks.push(chunk);
        }
      } catch (error) {
        try {
          await reader.cancel();
        } catch {
          // ignore cancellation failures
        }
        throw error;
      }
      if (chunks.length === 0) return new ArrayBuffer(0);
      if (chunks.length === 1) {
        const only = chunks[0];
        if (only.byteOffset === 0 && only.byteLength === only.buffer.byteLength) {
          return only.buffer;
        }
        return only.buffer.slice(only.byteOffset, only.byteOffset + only.byteLength);
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        const view = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        out.set(view, offset);
        offset += view.byteLength;
      }
      return out.buffer;
    }
    const buffer = await raceAbort(response.arrayBuffer(), watcher);
    if (buffer && buffer.byteLength > limitBytes) {
      const error = new Error(`response is larger than the ${limitBytes} byte limit`);
      error._noRetry = true;
      throw error;
    }
    return buffer;
  };

  const formatResult = async (format, state) => {
    const kind = toText(format || "text").toLowerCase();
    if (kind === "none" || kind === "empty") return "";
    if (kind === "json") {
      if (!state.text) return "";
      if (!state._parsed) {
        state._parsed = true;
        try {
          state._json = JSON.parse(state.text);
        } catch {
          state._json = undefined;
        }
      }
      return state._json === undefined ? "" : state._json;
    }
    if (kind === "blob") {
      if (!state.buffer) return "";
      return new Blob([state.buffer], {
        type: getHeader(state.headers, "content-type") || "application/octet-stream",
      });
    }
    if (kind === "arraybuffer" || kind === "array buffer" || kind === "buffer") {
      return state.buffer || new ArrayBuffer(0);
    }
    if (kind === "base64") {
      if (!state.buffer) return "";
      return bytesToBase64(new Uint8Array(state.buffer));
    }
    if (kind === "datauri" || kind === "data uri" || kind === "data-url") {
      if (!state.buffer) return "";
      return readAsDataURL(
        new Blob([state.buffer], {
          type: getHeader(state.headers, "content-type") || "application/octet-stream",
        }),
      );
    }
    return state.text || "";
  };

  const request = async (method, url, body, headers, format) => {
    const target = toText(url).trim();
    if (!target) {
      lastResponse = {
        ...lastResponse,
        status: 0,
        ok: false,
        url: "",
        buffer: null,
        text: "",
        error: "empty URL",
      };
      return "";
    }
    if (!fetchImpl) {
      lastResponse = {
        ...lastResponse,
        status: 0,
        ok: false,
        url: target,
        buffer: null,
        text: "",
        error: "fetch is not available",
      };
      return "";
    }

    const chosenMethod = (toText(method) || defaults.method || "GET").toUpperCase();
    const options = {
      method: chosenMethod,
      mode: defaults.mode,
      credentials: defaults.credentials,
      cache: defaults.cache,
      redirect: defaults.redirect,
      referrerPolicy: defaults.referrerPolicy,
    };

    const mergedHeaders = mergeHeaders(headers);
    if (Object.keys(mergedHeaders).length > 0) options.headers = mergedHeaders;

    const textBody = toText(body);
    if (!["GET", "HEAD"].includes(chosenMethod) && textBody !== "") {
      options.body = textBody;
    }

    const timeoutSeconds = Math.max(0, toNumber(defaults.timeout, 0));
    const retries = Math.max(0, Math.floor(toNumber(defaults.retries, 0)));
    const limitMB = Math.max(0, toNumber(defaults.maxResponseMB, 256));
    const limitBytes = limitMB > 0 ? limitMB * 1024 * 1024 : Infinity;
    const canRetry = IDEMPOTENT_METHODS.has(chosenMethod);
    const started = performance.now();
    let attempt = 0;

    for (;;) {
      const controller = typeof AbortController === "undefined" ? null : new AbortController();
      if (controller) options.signal = controller.signal;
      const token = { controller, url: target };
      activeRequests.add(token);
      const watcher = watchAbort(controller);
      let timer = null;
      if (controller && timeoutSeconds > 0) {
        timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000);
      }

      try {
        const response = await raceAbort(fetchImpl(target, options), watcher);
        // Keep the timeout and active-request token until the body is fully
        // consumed or cancelled, not just until headers arrive.
        const buffer = await readBodyBuffer(response, watcher, limitBytes);
        const state = {
          status: response.status,
          statusText: response.statusText || "",
          ok: !!response.ok,
          url: response.url || target,
          redirected: !!response.redirected,
          type: response.type || "",
          headers: readResponseHeaders(response.headers),
          buffer,
          text: bytesToText(new Uint8Array(buffer)),
          time: performance.now() - started,
          error: "",
        };
        lastResponse = state;
        return await formatResult(format, state);
      } catch (error) {
        const aborted =
          error && (error.name === "AbortError" || toText(error).toLowerCase().includes("abort"));
        const message = aborted
          ? timeoutSeconds > 0
            ? "timeout"
            : "aborted"
          : toText(error && error.message ? error.message : error);

        if (
          attempt < retries &&
          !aborted &&
          canRetry &&
          !(error && error._noRetry)
        ) {
          attempt += 1;
          await new Promise((resolve) => setTimeout(resolve, 120 * attempt));
          continue;
        }

        lastResponse = {
          ...lastResponse,
          status: 0,
          statusText: "",
          ok: false,
          url: target,
          redirected: false,
          type: "",
          headers: {},
          buffer: null,
          text: "",
          time: performance.now() - started,
          error: message,
        };
        return "";
      } finally {
        watcher.cleanup();
        if (timer) clearTimeout(timer);
        activeRequests.delete(token);
      }
    }
  };

  const doRequest = (args) =>
    request(args.METHOD, args.URL, args.BODY, args.HEADERS, args.FORMAT);

  const doFetch = (args) => request("GET", args.URL, "", "", args.FORMAT);
}
