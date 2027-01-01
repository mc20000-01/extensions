export async function runCommand(args) {
  const cmd = Cast.toString(args.CMD);
  lastCommand = cmd;
  lastOutput = "";
  lastError = "";
  lastExitCode = null;
  activeRequestCount += 1;
  requestRunning = true;
  const started = performance.now();

  try {
    const res = await fetchWithTimeout(
      bridgeUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ command: cmd }),
      },
      timeoutMs,
    );

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { stdout: text };
    }

    if (!res.ok) {
      throw new Error(data.error || `bridge returned HTTP ${res.status}`);
    }

    lastOutput = data.stdout ? String(data.stdout) : "";
    lastError = data.stderr || data.error || "";
    lastExitCode = typeof data.returncode === "number" ? data.returncode : null;
    if (data.truncated && !lastError) lastError = "output was truncated by the bridge";
  } catch (err) {
    lastOutput = "";
    lastError = String(err && err.message ? err.message : err);
    lastExitCode = null;
  } finally {
    lastDurationMs = performance.now() - started;
    activeRequestCount = Math.max(0, activeRequestCount - 1);
    requestRunning = activeRequestCount > 0;
    fireOutput();
  }

  if (lastError.trim()) return lastOutput.trim() ? lastOutput : lastError;
  return lastOutput;
}
