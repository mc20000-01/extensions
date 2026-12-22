export function lastStatus() {
  return lastResponse.status;
}

export function lastStatusText() {
  return lastResponse.statusText;
}

export function lastOk() {
  return !!lastResponse.ok;
}

export function lastHeader(args) {
  return getHeader(lastResponse.headers, args.NAME);
}

export function lastHeaders() {
  return JSON.stringify(lastResponse.headers || {});
}

export function lastBody() {
  return lastResponse.text || "";
}

export function lastBodyAs(args) {
  return formatResult(args.FORMAT, lastResponse);
}

export function lastJSONAt(args) {
  if (!lastResponse.text) return "";
  if (!lastResponse._parsed) {
    lastResponse._parsed = true;
    try {
      lastResponse._json = JSON.parse(lastResponse.text);
    } catch {
      lastResponse._json = undefined;
    }
  }
  if (lastResponse._json === undefined) return "";
  return getPath(lastResponse._json, args.PATH);
}

export function lastURL() {
  return lastResponse.url || "";
}

export function lastRedirected() {
  return !!lastResponse.redirected;
}

export function lastTime() {
  return lastResponse.time || 0;
}

export function lastError() {
  return lastResponse.error || "";
}
