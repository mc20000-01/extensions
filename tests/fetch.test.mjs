import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

const enc = new TextEncoder();

function makeResponse(bytes, options = {}) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const headers = options.headers || { "content-type": "text/plain", "x-test": "yes" };
  return {
    status: options.status ?? 200,
    statusText: options.statusText ?? "OK",
    ok: options.ok ?? true,
    url: options.url || "https://example.test/final",
    redirected: options.redirected ?? false,
    type: options.type || "basic",
    headers,
    arrayBuffer: async () => buffer.slice(0),
  };
}

await test("Fetch", async (t) => {
  const calls = [];
  let mode = "normal";
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (mode === "retry") {
      if (calls.filter((call) => call.url === url).length === 1) {
        throw new Error("network down");
      }
      return makeResponse(enc.encode("recovered"));
    }
    if (mode === "slow-headers") {
      return new Promise((resolve, reject) => {
        const signal = options.signal;
        const abort = () => {
          fetchImpl.cancelled = true;
          const error = new Error("request aborted");
          error.name = "AbortError";
          reject(error);
        };
        if (!signal) return;
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
    }
    if (mode === "slow-body") {
      let cancelled = false;
      return {
        ...makeResponse(new Uint8Array(0)),
        body: {
          getReader() {
            return {
              read: () => new Promise(() => {}),
              cancel: async () => {
                cancelled = true;
                fetchImpl.cancelled = cancelled;
              },
            };
          },
          cancel: async () => {},
        },
      };
    }
    if (mode === "too-large") {
      let cancelled = false;
      const chunks = [enc.encode("abcd"), enc.encode("efgh")];
      let index = 0;
      return {
        ...makeResponse(new Uint8Array(0)),
        body: {
          getReader() {
            return {
              read: async () => {
                if (index >= chunks.length) return { done: true, value: undefined };
                return { done: false, value: chunks[index++] };
              },
              cancel: async () => {
                cancelled = true;
                fetchImpl.cancelled = cancelled;
              },
            };
          },
          cancel: async () => {},
        },
      };
    }
    if (mode === "abort-body") {
      let cancelled = false;
      return {
        ...makeResponse(new Uint8Array(0)),
        body: {
          getReader() {
            return {
              read: () => new Promise(() => {}),
              cancel: async () => {
                cancelled = true;
                fetchImpl.cancelled = cancelled;
              },
            };
          },
          cancel: async () => {},
        },
      };
    }
    if (url.endsWith("/json")) {
      return makeResponse(enc.encode('{"a":{"b":2},"list":[1,2]}'), {
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.endsWith("/fail")) {
      throw new Error("network down");
    }
    return makeResponse(enc.encode("hello"));
  };

  const env = await loadExtension("Fetch", { fetch: fetchImpl });
  const ext = env.instance;

  t.eq(await ext.fetchText({ URL: "https://example.test/hello", FORMAT: "text" }), "hello", "text response");
  t.eq(ext.lastStatus(), 200, "last status");
  t.eq(ext.lastStatusText(), "OK", "status text");
  t.eq(ext.lastOk(), true, "last ok");
  t.eq(ext.lastHeader({ NAME: "X-Test" }), "yes", "header case insensitive");
  t.deepEq(JSON.parse(ext.lastHeaders()), { "content-type": "text/plain", "x-test": "yes" }, "all headers");
  t.eq(ext.lastBody(), "hello", "last body");
  t.eq(ext.lastURL(), "https://example.test/final", "last url");
  t.eq(ext.lastError(), "", "no error");
  t.ok(ext.lastTime() >= 0, "last time recorded");
  t.eq(ext.requestsRunning(), 0, "no active requests after completion");
  t.eq(calls[0].options.method, "GET", "GET method default");

  ext.setHeader({ NAME: "X-Foo", VALUE: "1" });
  ext.setHeader({ NAME: "x-foo", VALUE: "2" });
  ext.setHeader({ NAME: "X-Bar", VALUE: "three" });
  t.eq(await ext.request({
    METHOD: "POST",
    URL: "https://example.test/post",
    BODY: '{"value":1}',
    HEADERS: "X-Local: local",
    FORMAT: "text",
  }), "hello", "POST response");
  const postOptions = calls[1].options;
  t.eq(postOptions.method, "POST", "POST method");
  t.eq(postOptions.body, '{"value":1}', "POST body");
  t.eq(Object.keys(postOptions.headers).length, 3, "headers deduplicated");
  t.eq(postOptions.headers["x-foo"], "2", "header replaced case-insensitively");
  t.eq(postOptions.headers["X-Bar"], "three", "default header kept");
  t.eq(postOptions.headers["X-Local"], "local", "request header merged");
  ext.removeHeader({ NAME: "X-FOO" });
  ext.clearHeaders();
  t.eq(ext.headersFrom({ PAIRS: "A: 1\nB: two" }), '{"A":"1","B":"two"}', "parse header lines");
  t.eq(ext.headerOf({ HEADERS: "Content-Type: text/plain", NAME: "content-type" }), "text/plain", "headerOf");
  t.eq(ext.encodeUriComponent({ TEXT: "a b&c" }), "a%20b%26c", "encode component");
  t.eq(ext.decodeUriComponent({ TEXT: "a%20b" }), "a b", "decode component");
  t.eq(ext.queryFromJSON({ JSON: '{"a":"x y","b":"2"}' }), "a=x+y&b=2", "query from JSON");
  t.deepEq(JSON.parse(ext.queryToJSON({ TEXT: "?a=x+y&b=2" })), { a: "x y", b: "2" }, "query to JSON");
  t.eq(ext.base64Decode({ TEXT: ext.base64Encode({ TEXT: "hello" }) }), "hello", "base64 round trip");

  t.deepEq(
    await ext.fetchRequest({ URL: "https://example.test/json", FORMAT: "json" }),
    { a: { b: 2 }, list: [1, 2] },
    "JSON format",
  );
  t.eq(ext.lastJSONAt({ PATH: 'a["b"]' }), 2, "lastJSONAt nested path");
  t.eq(ext.lastJSONAt({ PATH: "list[1]" }), 2, "lastJSONAt array path");
  t.eq(
    await ext.fetchRequest({ URL: "https://example.test/hello", FORMAT: "base64" }),
    "aGVsbG8=",
    "base64 format",
  );

  // Timeout must still be active while the response body is being read.
  calls.length = 0;
  fetchImpl.cancelled = false;
  mode = "slow-body";
  ext.setRequestTimeout({ SECONDS: 0.02 });
  ext.setRequestRetries({ COUNT: 0 });
  const timed = await ext.fetchText({ URL: "https://example.test/slow", FORMAT: "text" });
  t.eq(timed, "", "timeout returns empty");
  t.eq(ext.lastError(), "timeout", "timeout error recorded");
  t.eq(ext.requestsRunning(), 0, "timed out request cleaned up");
  t.eq(fetchImpl.cancelled, true, "body reader cancelled on timeout");
  t.eq(calls.length, 1, "timeout not retried");

  // Timeout also covers a server that never sends headers.
  calls.length = 0;
  fetchImpl.cancelled = false;
  mode = "slow-headers";
  ext.setRequestTimeout({ SECONDS: 0.02 });
  ext.setRequestRetries({ COUNT: 0 });
  const noHeaders = await ext.fetchText({ URL: "https://example.test/slow-headers", FORMAT: "text" });
  t.eq(noHeaders, "", "slow headers timeout returns empty");
  t.eq(ext.lastError(), "timeout", "slow headers timeout error");
  t.eq(ext.requestsRunning(), 0, "slow headers request cleaned up");
  t.eq(fetchImpl.cancelled, true, "slow headers request aborted");
  t.eq(calls.length, 1, "slow headers timeout not retried");

  // Response size limit cancels the stream and is not retried.
  calls.length = 0;
  fetchImpl.cancelled = false;
  mode = "too-large";
  ext.setRequestTimeout({ SECONDS: 0 });
  ext.setRequestRetries({ COUNT: 2 });
  ext.setResponseLimit({ MEGABYTES: 0.000001 });
  const limited = await ext.fetchText({ URL: "https://example.test/large", FORMAT: "text" });
  t.eq(limited, "", "large response rejected");
  t.ok(ext.lastError().includes("byte limit"), "size limit error");
  t.eq(fetchImpl.cancelled, true, "body reader cancelled on size limit");
  t.eq(calls.length, 1, "size limit not retried");
  ext.setResponseLimit({ MEGABYTES: 256 });

  // Idempotent GET retries; POST is never replayed.
  calls.length = 0;
  mode = "retry";
  ext.setRequestRetries({ COUNT: 2 });
  t.eq(await ext.fetchText({ URL: "https://example.test/retry", FORMAT: "text" }), "recovered", "GET retried");
  t.eq(calls.length, 2, "GET attempted twice");
  calls.length = 0;
  ext.setRequestRetries({ COUNT: 2 });
  t.eq(await ext.request({
    METHOD: "POST",
    URL: "https://example.test/fail",
    BODY: "x",
    HEADERS: "",
    FORMAT: "text",
  }), "", "POST fails");
  t.eq(calls.length, 1, "POST not retried");
  t.eq(ext.lastError(), "network down", "POST error recorded");
  ext.setRequestRetries({ COUNT: 0 });

  // Aborting a slow body request cancels the stream and reports "aborted".
  calls.length = 0;
  fetchImpl.cancelled = false;
  mode = "abort-body";
  ext.setRequestTimeout({ SECONDS: 0 });
  const pending = ext.fetchText({ URL: "https://example.test/slow2", FORMAT: "text" });
  await Promise.resolve();
  await Promise.resolve();
  t.ok(ext.requestsRunning() > 0, "request active during body read");
  ext.abortRequests();
  t.eq(await pending, "", "aborted returns empty");
  t.eq(ext.lastError(), "aborted", "abort error recorded");
  t.eq(fetchImpl.cancelled, true, "body cancelled on abort");
  t.eq(ext.requestsRunning(), 0, "aborted request cleaned up");

  t.eq((await ext.lastBodyAs({ FORMAT: "arraybuffer" })).byteLength, 0, "last buffer reset after abort");
  env.close();
});
