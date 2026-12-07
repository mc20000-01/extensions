export function encodeUri(args) {
  return encodeURI(String(args.TEXT ?? ""));
}

export function decodeUri(args) {
  try {
    return decodeURI(String(args.TEXT ?? ""));
  } catch {
    return "";
  }
}

export function encodeUriComponent(args) {
  return encodeURIComponent(String(args.TEXT ?? ""));
}

export function decodeUriComponent(args) {
  try {
    return decodeURIComponent(String(args.TEXT ?? ""));
  } catch {
    return "";
  }
}

export function queryFromJSON(args) {
  let parsed;
  try {
    parsed = JSON.parse(String(args.JSON ?? ""));
  } catch {
    return "";
  }
  if (!parsed || typeof parsed !== "object") return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(parsed)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else {
      params.append(key, String(value));
    }
  }
  return params.toString();
}

export function queryToJSON(args) {
  const text = String(args.TEXT ?? "").replace(/^\?/, "");
  const params = new URLSearchParams(text);
  const out = {};
  for (const [key, value] of params) {
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      out[key] = Array.isArray(out[key]) ? out[key].concat(value) : [out[key], value];
    } else {
      out[key] = value;
    }
  }
  return JSON.stringify(out);
}

export function base64Encode(args) {
  return bytesToBase64(textEncoder.encode(String(args.TEXT ?? "")));
}

export function base64Decode(args) {
  try {
    return bytesToText(base64ToBytes(args.TEXT));
  } catch {
    return "";
  }
}

export function dataURI(args) {
  const mime = String(args.MIME || "text/plain");
  const encoded = bytesToBase64(textEncoder.encode(String(args.TEXT ?? "")));
  return `data:${mime};base64,${encoded}`;
}
