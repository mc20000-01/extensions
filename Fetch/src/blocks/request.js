export function request(args) {
  return doRequest(args);
}

export function fetchRequest(args) {
  return doRequest(args);
}

export function fetchText(args) {
  return doFetch(args);
}

export async function downloadURL(args) {
  const blob = await doRequest({
    METHOD: "GET",
    URL: args.URL,
    BODY: "",
    HEADERS: "",
    FORMAT: "blob",
  });
  if (!blob) return "";
  saveBlob(blob, args.FILENAME);
  return "";
}
