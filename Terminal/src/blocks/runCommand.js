export async function runCommand(args) {
  const cmd = Cast.toString(args.CMD);
  requestRunning = true;

  try {
    const res = await doFetch(bridgeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: cmd }),
    });

    let data;
    try {
      data = await res.json();
    } catch {
      data = { stdout: "", stderr: "", error: "invalid json response" };
    }

    lastOutput = data.stdout ? String(data.stdout) : "";
    lastError = data.stderr || data.error || "";
    lastExitCode = typeof data.returncode === "number" ? data.returncode : null;
    fireOutput();
  } catch (err) {
    lastOutput = "";
    lastError = String(err);
    lastExitCode = null;
    fireOutput();
  } finally {
    requestRunning = false;
  }

  if (lastOutput.trim()) return lastOutput;
  if (lastError.trim()) return lastError;
  return "";
}
