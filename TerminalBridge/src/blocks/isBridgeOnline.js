export async function isBridgeOnline() {
  const key = bridgeBaseUrl() + "|" + bridgePassword;
  if (healthCheck && healthCheckKey === key) return healthCheck;
  healthCheckKey = key;
  const check = (async () => {
    try {
      const res = await fetchWithTimeout(
        bridgeBaseUrl() + "/health",
        { method: "GET", headers: authHeaders() },
        timeoutMs > 0 ? Math.min(timeoutMs, 5000) : 5000,
      );
      return res.ok;
    } catch {
      return false;
    } finally {
      if (healthCheck === check) healthCheck = null;
    }
  })();
  healthCheck = check;
  return check;
}
