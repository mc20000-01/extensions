export function setHeader(args) {
  const name = String(args.NAME || "").trim();
  if (!name) return;
  const wanted = name.toLowerCase();
  for (const key of defaultHeaders.keys()) {
    if (key.toLowerCase() === wanted) defaultHeaders.delete(key);
  }
  defaultHeaders.set(name, String(args.VALUE ?? ""));
}

export function removeHeader(args) {
  const wanted = String(args.NAME || "").toLowerCase();
  for (const key of defaultHeaders.keys()) {
    if (key.toLowerCase() === wanted) defaultHeaders.delete(key);
  }
}

export function clearHeaders() {
  defaultHeaders.clear();
}

export function headersFrom(args) {
  return JSON.stringify(parseHeaders(args.PAIRS));
}

export function headerOf(args) {
  return getHeader(parseHeaders(args.HEADERS), args.NAME);
}

export function setMode(args) {
  defaults.mode = String(args.MODE || "cors");
}

export function setCredentials(args) {
  defaults.credentials = String(args.CREDENTIALS || "same-origin");
}

export function setCache(args) {
  defaults.cache = String(args.CACHE || "default");
}

export function setRedirect(args) {
  defaults.redirect = String(args.REDIRECT || "follow");
}

export function setReferrerPolicy(args) {
  defaults.referrerPolicy = String(args.POLICY || "strict-origin-when-cross-origin");
}

export function setRequestTimeout(args) {
  defaults.timeout = Math.max(0, Number(args.SECONDS) || 0);
}

export function setRequestRetries(args) {
  defaults.retries = Math.max(0, Math.floor(Number(args.COUNT) || 0));
}

export function setResponseLimit(args) {
  const mb = Number(args.MEGABYTES);
  defaults.maxResponseMB = Number.isFinite(mb) && mb >= 0 ? mb : 256;
}
