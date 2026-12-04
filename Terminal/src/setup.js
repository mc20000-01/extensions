export function setup() {
  const extensionId = "terminal";
  const { Cast } = Scratch;
  const DEFAULT_BRIDGE_URL = "http://127.0.0.1:3050/run";

  let lastOutput = "";
  let lastError = "";
  let lastExitCode = null;
  let requestRunning = false;
  let bridgeUrl = DEFAULT_BRIDGE_URL;

  const clearOutput = () => {
    lastOutput = "";
    lastError = "";
    lastExitCode = null;
  };

  const fireOutput = () => {
    const runtime = Scratch.vm && Scratch.vm.runtime;
    if (!runtime) return;
    runtime.startHats(extensionId + "_whenOutput");
  };

  const doFetch = (url, options) => Scratch.fetch(url, options);

  Scratch.vm.runtime.on("RUNTIME_DISPOSED", clearOutput);
}
