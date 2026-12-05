export function lastExitCodeBlock() {
  return lastExitCode === null ? "" : String(lastExitCode);
}
