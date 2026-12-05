export function downloadServer() {
  downloadText("terminal-server.py", SERVER_SOURCE, "text/x-python");
}

export function downloadRequirements() {
  downloadText("requirements.txt", REQUIREMENTS_SOURCE, "text/plain");
}
