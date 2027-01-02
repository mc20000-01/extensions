export const setup = [
  function setup() {
    const extensionId = "pentablet";
    const { Cast } = Scratch;
    const DEFAULT_URL = "ws://127.0.0.1:8765/ws";
    const DEFAULT_STAGE_WIDTH = 480;
    const DEFAULT_STAGE_HEIGHT = 360;
    const KINDS = ["down", "move", "up", "tap"];
    const KIND_SET = new Set(KINDS);
    const TOOLS = ["pen", "eraser", "finger"];
    const TOOL_SET = new Set(TOOLS);
    const stageSizeCache = { width: DEFAULT_STAGE_WIDTH, height: DEFAULT_STAGE_HEIGHT };
    const doFetch =
      Scratch.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);

    let socket = null;
    let connected = false;
    let padUrl = DEFAULT_URL;
    let lastError = "";
    let online = false;
    let mode = "";
    let pressureAvailable = false;
    let lastEvent = null;
    let lastSeq = 0;
    let down = false;
    let eventCount = 0;
    let replayUntil = -1;

    const runtime = () => Scratch.vm && Scratch.vm.runtime;

    const HAT_IDS = {
      pointer: extensionId + "_whenPointer",
      down: extensionId + "_whenDown",
      up: extensionId + "_whenUp",
      move: extensionId + "_whenMove",
    };
    const fireHat = (id) => {
      const vmRuntime = runtime();
      if (!vmRuntime || typeof vmRuntime.startHats !== "function") return;
      vmRuntime.startHats(id);
    };

    const stageSize = () => {
      const vmRuntime = runtime();
      stageSizeCache.width =
        vmRuntime && Number(vmRuntime.stageWidth) > 0
          ? Number(vmRuntime.stageWidth)
          : DEFAULT_STAGE_WIDTH;
      stageSizeCache.height =
        vmRuntime && Number(vmRuntime.stageHeight) > 0
          ? Number(vmRuntime.stageHeight)
          : DEFAULT_STAGE_HEIGHT;
      return stageSizeCache;
    };

    const clamp01 = (value, fallback) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return fallback;
      return Math.min(1, Math.max(0, number));
    };

    const finiteOr = (value, fallback) => {
      const number = Number(value);
      return Number.isFinite(number) ? number : fallback;
    };

    const readHello = (data) => {
      if (data.pointer_mode) mode = String(data.pointer_mode);
      if (typeof data.pressure === "boolean") pressureAvailable = data.pressure;
      if (data.seq !== undefined) {
        lastSeq = finiteOr(data.seq, lastSeq);
        // The server replays its last 64 events after hello. They all have a
        // seq at or below this one, so they must not retrigger hats.
        replayUntil = lastSeq;
      }
    };

    const toRecord = (data) => {
      if (!data || typeof data !== "object") return null;

      const type = String(data.type || "").toLowerCase();
      const rawKind = String(data.kind || (type === "pointer" ? "" : type)).toLowerCase();
      if (type !== "pointer" && !KIND_SET.has(rawKind)) return null;

      const kind = KIND_SET.has(rawKind) ? rawKind : "move";
      const tool = String(data.tool || "").toLowerCase();

      return {
        kind,
        x: clamp01(data.x, 0),
        y: clamp01(data.y, 0),
        pressure: clamp01(data.pressure, 0),
        tool: TOOL_SET.has(tool) ? tool : "finger",
        seq: finiteOr(data.seq, lastSeq + 1),
        time: finiteOr(data.time, Date.now() / 1000),
      };
    };

    const handleRecord = (record) => {
      lastEvent = record;
      lastSeq = record.seq;
      eventCount += 1;

      if (record.kind === "down") down = true;
      if (record.kind === "up" || record.kind === "tap") down = false;

      if (record.seq <= replayUntil) return;

      fireHat(HAT_IDS.pointer);
      if (record.kind === "down") {
        fireHat(HAT_IDS.down);
      } else if (record.kind === "up") {
        fireHat(HAT_IDS.up);
      } else if (record.kind === "move") {
        fireHat(HAT_IDS.move);
      } else if (record.kind === "tap") {
        fireHat(HAT_IDS.down);
        fireHat(HAT_IDS.up);
      }
    };

    const handleMessage = (text) => {
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return;
      }
      if (!data || typeof data !== "object") return;

      if (data.type === "hello") {
        readHello(data);
        return;
      }

      const record = toRecord(data);
      if (record) handleRecord(record);
    };

    const closeSocket = () => {
      const current = socket;
      socket = null;
      connected = false;
      if (!current) return;
      try {
        current.close();
      } catch {
        // already closed
      }
    };

    const openSocket = (url) => {
      const target = String(url == null ? "" : url).trim() || DEFAULT_URL;
      if (socket && target === padUrl && (connected || socket.readyState === 0)) return;
      closeSocket();

      padUrl = target;
      lastError = "";
      replayUntil = -1;

      if (typeof WebSocket !== "function") {
        lastError = "websocket is unavailable";
        return;
      }

      let next;
      try {
        next = new WebSocket(target);
      } catch (error) {
        lastError = String(error && error.message ? error.message : error);
        return;
      }

      socket = next;
      next.onopen = () => {
        if (socket !== next) return;
        connected = true;
        lastError = "";
      };
      next.onclose = () => {
        if (socket !== next) return;
        connected = false;
        socket = null;
      };
      next.onerror = () => {
        if (socket !== next) return;
        lastError = "websocket error";
      };
      next.onmessage = (event) => {
        if (socket !== next) return;
        handleMessage(event.data);
      };
    };

    const httpBase = (url) => {
      const text = String(url == null ? "" : url).trim() || padUrl;
      return text
        .replace(/^ws:/i, "http:")
        .replace(/^wss:/i, "https:")
        .replace(/\/+$/, "")
        .replace(/\/ws$/i, "");
    };

    const probeServer = async (url) => {
      const base = httpBase(url);

      if (!doFetch) {
        online = false;
        lastError = "fetch is unavailable";
        return;
      }

      try {
        const response = await doFetch(base + "/api/pointer/events?limit=1");
        if (!response || !response.ok) {
          online = false;
          lastError = "padstation did not respond";
          return;
        }
        const data = await response.json();
        online = true;
        lastError = "";
        if (data.pointer_mode) mode = String(data.pointer_mode);
        if (typeof data.pressure === "boolean") pressureAvailable = data.pressure;
        if (data.seq !== undefined) lastSeq = finiteOr(data.seq, lastSeq);
      } catch (error) {
        online = false;
        lastError = String(error && error.message ? error.message : error);
      }
    };

    const reset = () => {
      lastEvent = null;
      lastSeq = 0;
      down = false;
      eventCount = 0;
      replayUntil = -1;
    };

    Scratch.vm.runtime.on("RUNTIME_DISPOSED", () => {
      closeSocket();
      reset();
    });
  },
];
