export function getRecordedFrames() {
  const { recordedFrames } = window.__VM_TOOLS__;
  return recordedFrames().map(f => f.data);
}