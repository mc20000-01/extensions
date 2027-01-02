import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("PenTablet", async (t) => {
  const sockets = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.closed = false;
      sockets.push(this);
    }
    close() {
      this.closed = true;
      this.readyState = 3;
      if (this.onclose) this.onclose({});
    }
    open() {
      this.readyState = 1;
      if (this.onopen) this.onopen({});
    }
    message(data) {
      if (this.onmessage) this.onmessage({ data: JSON.stringify(data) });
    }
  }
  let fetchMode = "ok";
  const fetchCalls = [];
  const fetchImpl = async (url) => {
    fetchCalls.push(url);
    if (fetchMode === "fail") throw new Error("offline");
    return {
      ok: true,
      status: 200,
      async json() {
        return { pointer_mode: "finger", pressure: false, seq: 9 };
      },
    };
  };
  const env = await loadExtension("PenTablet", {
    globals: { WebSocket: FakeSocket },
    fetch: fetchImpl,
  });
  const ext = env.instance;

  t.eq(ext.isConnected(), false, "not connected initially");
  t.eq(ext.isOnline(), false, "not online initially");
  t.eq(ext.padstationUrl(), "ws://127.0.0.1:8765/ws", "default url");

  ext.connect({ URL: "ws://127.0.0.1:9999/ws" });
  t.eq(sockets.length, 1, "socket opened");
  t.eq(sockets[0].url, "ws://127.0.0.1:9999/ws", "socket url");
  t.eq(ext.padstationUrl(), "ws://127.0.0.1:9999/ws", "stored url");
  ext.connect({ URL: "ws://127.0.0.1:9999/ws" });
  t.eq(sockets.length, 1, "duplicate connect reuses pending socket");
  sockets[0].open();
  t.eq(ext.isConnected(), true, "connected on open");

  sockets[0].message({ type: "hello", pointer_mode: "pen", pressure: true, seq: 5 });
  t.eq(ext.pointerMode(), "pen", "hello mode");
  t.eq(ext.hasPressure(), true, "hello pressure");
  sockets[0].message({ type: "pointer", kind: "down", x: 0.9, y: 0.2, pressure: 0.4, tool: "pen", seq: 4 });
  t.eq(env.startHatsCalls.length, 0, "replayed sequence ignored");
  sockets[0].message({ type: "pointer", kind: "down", x: 0.25, y: 0.75, pressure: 0.5, tool: "pen", seq: 6 });
  t.eq(env.startHatsCalls.length, 2, "down fires pointer and down hats");
  t.eq(env.startHatsCalls[0], "pentablet_whenPointer", "pointer hat id");
  t.eq(env.startHatsCalls[1], "pentablet_whenDown", "down hat id");
  t.close(ext.penX(), 0.25, 1e-12, "pen x");
  t.close(ext.penY(), 0.75, 1e-12, "pen y");
  t.close(ext.pressure(), 0.5, 1e-12, "pressure");
  t.close(ext.stageX(), -120, 1e-12, "stage x");
  t.close(ext.stageY(), -90, 1e-12, "stage y");

  sockets[0].message({ type: "tap", x: 2, y: -1, pressure: 2, tool: "eraser", seq: 7 });
  t.eq(env.startHatsCalls.length, 5, "tap fires pointer, down, up");
  t.eq(env.startHatsCalls[3], "pentablet_whenDown", "tap down hat");
  t.eq(env.startHatsCalls[4], "pentablet_whenUp", "tap up hat");
  t.close(ext.penX(), 1, 1e-12, "pen x clamps high");
  t.close(ext.penY(), 0, 1e-12, "pen y clamps low");
  t.close(ext.pressure(), 1, 1e-12, "pressure clamps high");

  await ext.checkServer({ URL: "ws://127.0.0.1:9999/ws" });
  t.eq(ext.isOnline(), true, "server probe online");
  t.ok(fetchCalls[0].endsWith("/api/pointer/events?limit=1"), "probe endpoint");
  t.eq(ext.pointerMode(), "finger", "probe updates mode");
  fetchMode = "fail";
  await ext.checkServer({ URL: "ws://127.0.0.1:9999/ws" });
  t.eq(ext.isOnline(), false, "probe failure offline");
  t.eq(ext.lastErrorBlock(), "offline", "probe error saved");

  ext.disconnect();
  t.eq(ext.isConnected(), false, "disconnected");
  t.eq(sockets[0].closed, true, "socket closed");
  env.close();
});
