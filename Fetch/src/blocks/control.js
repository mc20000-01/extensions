export function abortRequests() {
  for (const token of activeRequests) {
    try {
      if (token.controller) token.controller.abort();
    } catch {
      // ignore
    }
  }
  activeRequests.clear();
}

export function requestsRunning() {
  return activeRequests.size;
}
