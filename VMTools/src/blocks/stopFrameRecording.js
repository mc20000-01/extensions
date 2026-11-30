export function stopFrameRecording() {
  const { getRecorder } = window.__VM_TOOLS__;
  const recorder = getRecorder();
  if (recorder) {
    clearInterval(recorder);
    window.__VM_TOOLS__.setRecorder(null);
  }
}