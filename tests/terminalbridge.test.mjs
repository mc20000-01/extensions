import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

function response(body, options = {}) {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}

await test("TerminalBridge", async (t) => {
  const calls = [];
  let mode = "ok";
  const pendingFetches = [];
  const fetchMock = async (url, options) => {
    calls.push({ url, options });
    if (mode === "deferred") {
      return new Promise((resolve) => {
        pendingFetches.push(resolve);
      });
    }
    if (mode === "hang") {
      return new Promise(() => {});
    }
    if (mode === "network") {
      throw new Error("network down");
    }
    if (mode === "health-defer") {
      return new Promise((resolve) => {
        pendingFetches.push(resolve);
      });
    }
    if (mode === "health-fail") {
      return { ok: false, status: 500 };
    }
    if (mode === "raw") {
      return response("plain output");
    }
    if (mode === "http-error") {
      return response({ error: "boom" }, { ok: false, status: 500 });
    }
    if (mode === "truncated") {
      return response({ stdout: "cut", truncated: true });
    }
    return response({ stdout: "hello\n", stderr: "", returncode: 0 });
  };
  const env = await loadExtension("TerminalBridge");
  env.sandbox.Scratch.fetch = fetchMock;
  const ext = env.instance;

  t.eq(ext.bridgeUrlBlock(), "http://127.0.0.1:3050/run", "default bridge url");
  ext.setBridgeUrlBlock({ URL: "127.0.0.1:9999" });
  t.eq(ext.bridgeUrlBlock(), "http://127.0.0.1:9999", "scheme added to URL");
  ext.setBridgeUrlBlock({ URL: "   " });
  t.eq(ext.bridgeUrlBlock(), "http://127.0.0.1:3050/run", "empty URL resets default");
  ext.setBridgePasswordBlock({ PASSWORD: "secret!" });
  ext.setBridgeUrlBlock({ URL: "http://127.0.0.1:9999/run" });

  // Successful command and result blocks.
  const okResult = await ext.runCommand({ CMD: "echo hello" });
  t.eq(okResult, "hello\n", "runCommand returns stdout");
  t.eq(ext.lastOutputBlock(), "hello\n", "last output stored");
  t.eq(ext.lastErrorBlock(), "", "no error on success");
  t.eq(ext.lastExitCodeBlock(), "0", "exit code formatted");
  t.eq(ext.lastCommandBlock(), "echo hello", "last command stored");
  t.ok(ext.lastDurationBlock() >= 0, "duration is rounded non-negative");
  t.eq(ext.requestRunningBlock(), false, "request finished");
  t.eq(calls[0].url, "http://127.0.0.1:9999/run", "command posted to bridge url");
  t.eq(calls[0].options.method, "POST", "command uses POST");
  t.eq(calls[0].options.headers["X-Bridge-Password"], "secret!", "password header sent");
  t.eq(JSON.parse(calls[0].options.body).command, "echo hello", "command body");
  t.ok(env.startHatsCalls.includes("terminalbridge_whenOutput"), "whenOutput hat fires");

  mode = "raw";
  t.eq(await ext.runCommand({ CMD: "raw" }), "plain output", "non-json response treated as stdout");
  t.eq(ext.lastExitCodeBlock(), "", "missing returncode stays empty");

  mode = "http-error";
  t.eq(await ext.runCommand({ CMD: "fail" }), "boom", "HTTP error message returned");
  t.eq(ext.lastOutputBlock(), "", "HTTP error clears output");
  t.eq(ext.lastErrorBlock(), "boom", "HTTP error stored");
  t.eq(ext.lastExitCodeBlock(), "", "HTTP error clears exit code");

  mode = "truncated";
  t.eq(await ext.runCommand({ CMD: "cut" }), "cut", "truncated output returned");
  t.eq(ext.lastErrorBlock(), "output was truncated by the bridge", "truncation warning stored");

  mode = "network";
  t.eq(await ext.runCommand({ CMD: "down" }), "network down", "network error returned");
  t.eq(ext.lastErrorBlock(), "network down", "network error stored");
  t.eq(ext.requestRunningBlock(), false, "failed request not running");

  // Timeout aborts the signal and reports the timeout.
  mode = "hang";
  ext.setTimeoutBlock({ MS: 20 });
  let hangOptions = null;
  const baseFetch = env.sandbox.Scratch.fetch;
  env.sandbox.Scratch.fetch = (url, options) => {
    hangOptions = options;
    return baseFetch(url, options);
  };
  t.eq(await ext.runCommand({ CMD: "slow" }), "request timed out after 20 ms", "timeout error returned");
  t.eq(ext.lastErrorBlock(), "request timed out after 20 ms", "timeout error stored");
  t.ok(hangOptions.signal && hangOptions.signal.aborted, "timeout aborts request signal");
  ext.setTimeoutBlock({ MS: 0 });
  env.sandbox.Scratch.fetch = baseFetch;

  // Concurrent commands keep requestRunning true until all finish.
  mode = "deferred";
  const concurrentCalls = calls.length;
  const first = ext.runCommand({ CMD: "one" });
  t.eq(ext.requestRunningBlock(), true, "first request running");
  const second = ext.runCommand({ CMD: "two" });
  t.eq(calls.length, concurrentCalls + 2, "second request sent");
  pendingFetches[0](response({ stdout: "one-out", returncode: 1 }));
  t.eq(await first, "one-out", "first concurrent result");
  t.eq(ext.requestRunningBlock(), true, "still running while second active");
  pendingFetches[1](response({ stdout: "two-out", returncode: 2 }));
  t.eq(await second, "two-out", "second concurrent result");
  t.eq(ext.requestRunningBlock(), false, "all concurrent requests finished");
  t.eq(ext.lastExitCodeBlock(), "2", "last exit code from final response");

  // Health check shares an in-flight request and caches failures only while pending.
  mode = "health-defer";
  const health1 = ext.isBridgeOnline();
  const health2 = ext.isBridgeOnline();
  t.eq(calls[calls.length - 1].url, "http://127.0.0.1:9999/health", "health URL derived from bridge URL");
  t.eq(calls[calls.length - 1].options.headers["X-Bridge-Password"], "secret!", "health auth header");
  const callCount = calls.length;
  pendingFetches[pendingFetches.length - 1]({ ok: true });
  t.eq(await health1, true, "health online");
  t.eq(await health2, true, "health shared result");
  t.eq(calls.length, callCount, "in-flight health check shared");
  mode = "health-fail";
  t.eq(await ext.isBridgeOnline(), false, "health failure");
  t.eq(calls.length, callCount + 1, "settled health check not cached");
  t.eq(await ext.isBridgeOnline(), false, "health failure repeats");

  // Async block and reset/clear helpers.
  mode = "ok";
  ext.runCommandAsync({ CMD: "async" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  t.eq(ext.lastCommandBlock(), "async", "async command launched");
  t.eq(ext.lastOutputBlock(), "hello\n", "async output stored");
  ext.clearOutputBlock();
  t.eq(ext.lastOutputBlock(), "", "clear output resets output");
  t.eq(ext.lastErrorBlock(), "", "clear output resets error");
  t.eq(ext.lastExitCodeBlock(), "", "clear output resets exit code");
  t.eq(ext.lastDurationBlock(), 0, "clear output resets duration");
  t.eq(ext.lastCommandBlock(), "async", "clear output keeps last command");
  ext.resetBridge();
  t.eq(ext.bridgeUrlBlock(), "http://127.0.0.1:3050/run", "reset restores default url");
  mode = "ok";
  calls.length = 0;
  await ext.runCommand({ CMD: "after reset" });
  t.eq(calls[0].options.headers["X-Bridge-Password"], undefined, "reset clears password header");
  env.close();
});

await test("TerminalBridge server queue", async (t) => {
  const serverPath = fileURLToPath(new URL("../TerminalBridge/server.py", import.meta.url));
  const script = `
import hashlib, importlib.util, json, os, pathlib, sys, tempfile, threading, types

server_path = sys.argv[1]
tmp = tempfile.TemporaryDirectory()
auth = pathlib.Path(tmp.name) / "auth.json"
salt = os.urandom(16)
digest = hashlib.pbkdf2_hmac("sha256", b"test", salt, 1000)
auth.write_text(json.dumps({
    "version": 1,
    "algorithm": "pbkdf2_sha256",
    "iterations": 1000,
    "salt": salt.hex(),
    "hash": digest.hex(),
}), encoding="utf-8")
os.environ["TERM_BRIDGE_AUTH_FILE"] = str(auth)
sys.modules["flask_cors"] = types.SimpleNamespace(CORS=lambda app: None)

def load(name):
    spec = importlib.util.spec_from_file_location(name, server_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

os.environ["TERM_BRIDGE_MAX_QUEUE_LINES"] = "2"
mod = load("bridge_server_bounded")
assert mod.MAX_QUEUE_LINES == 2, mod.MAX_QUEUE_LINES
assert mod.output_queue.maxsize == 2, mod.output_queue.maxsize
for i in range(2):
    mod.output_queue.put_nowait(f"held-{i}")
started = threading.Event()
finished = threading.Event()

def writer():
    started.set()
    mod.output_queue.put("extra")
    finished.set()

thread = threading.Thread(target=writer, daemon=True)
thread.start()
assert started.wait(1)
assert not finished.wait(0.2), "queue did not block the writer"
assert mod.output_queue.get_nowait() == "held-0"
assert mod.output_queue.get_nowait() == "held-1"
assert finished.wait(2), "writer did not resume"
assert mod.output_queue.get_nowait() == "extra"
mod.shutdown()

os.environ.pop("TERM_BRIDGE_MAX_QUEUE_LINES", None)
mod_default = load("bridge_server_default")
assert mod_default.MAX_QUEUE_LINES == 4096, mod_default.MAX_QUEUE_LINES
assert mod_default.output_queue.maxsize == 4096, mod_default.output_queue.maxsize
mod_default.shutdown()
print("ok")
`;
  const result = spawnSync("python3", ["-c", script, serverPath], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
    timeout: 30000,
  });
  t.eq(result.status, 0, `python server check: ${result.stderr || result.stdout}`);
  t.eq(result.stdout.trim().split("\n").pop(), "ok", "bounded queue behavior");
});
