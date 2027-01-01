import { readFileSync } from "node:fs";

const serverSource = readFileSync(new URL("../server.py", import.meta.url), "utf8");
const requirementsSource = readFileSync(
  new URL("../requirements.txt", import.meta.url),
  "utf8",
);

export const setup = [
  `const SERVER_SOURCE = ${JSON.stringify(serverSource)};`,
  `const REQUIREMENTS_SOURCE = ${JSON.stringify(requirementsSource)};`,
  function setup() {
    const extensionId = "terminalbridge";
    const { Cast } = Scratch;
    // The local bridge only listens on loopback, so plain HTTP is intended.
    const BRIDGE_SCHEME = "http";
    const DEFAULT_BRIDGE_URL = `${BRIDGE_SCHEME}://127.0.0.1:3050/run`;
    const DEFAULT_TIMEOUT_MS = 30000;
    const MAX_TIMEOUT_MS = 600000;

    let lastOutput = "";
    let lastError = "";
    let lastExitCode = null;
    let lastCommand = "";
    let lastDurationMs = 0;
    let requestRunning = false;
    let activeRequestCount = 0;
    let bridgeUrl = DEFAULT_BRIDGE_URL;
    let bridgePassword = "";
    let timeoutMs = DEFAULT_TIMEOUT_MS;
    let healthCheck = null;
    let healthCheckKey = "";

    const clearOutput = () => {
      lastOutput = "";
      lastError = "";
      lastExitCode = null;
      lastDurationMs = 0;
    };

    const bridgeBaseUrl = () => bridgeUrl.trim().replace(/\/+$/, "").replace(/\/run$/, "");

    const authHeaders = () =>
      bridgePassword ? { "X-Bridge-Password": bridgePassword } : {};

    const fireOutput = () => {
      const runtime = Scratch.vm && Scratch.vm.runtime;
      if (!runtime) return;
      runtime.startHats(extensionId + "_whenOutput");
    };

    const doFetch = (url, options) => Scratch.fetch(url, options);

    const fetchWithTimeout = async (url, options, ms) => {
      if (!ms || ms <= 0) return doFetch(url, options);

      const controller = typeof AbortController === "function" ? new AbortController() : null;
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          if (controller) controller.abort();
          reject(new Error(`request timed out after ${ms} ms`));
        }, ms);
      });

      try {
        return await Promise.race([
          doFetch(url, controller ? { ...options, signal: controller.signal } : options),
          timeout,
        ]);
      } finally {
        clearTimeout(timer);
      }
    };

    const downloadText = (filename, text, mime) => {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const resetConnection = () => {
      bridgeUrl = DEFAULT_BRIDGE_URL;
      bridgePassword = "";
      healthCheck = null;
      healthCheckKey = "";
    };

    // The extension outlives a project, so do not let a newly loaded project
    // inherit the previous project's bridge address or password.
    Scratch.vm.runtime.on("PROJECT_LOADED", resetConnection);
    Scratch.vm.runtime.on("RUNTIME_DISPOSED", clearOutput);
  },
];
