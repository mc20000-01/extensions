export async function isBridgeOnline() {
  try {
    const res = await fetchWithTimeout(
      bridgeBaseUrl() + "/health",
      { method: "GET", headers: authHeaders() },
      timeoutMs > 0 ? Math.min(timeoutMs, 5000) : 5000,
    );
    return res.ok;
  } catch {
    return false;
  }
}
