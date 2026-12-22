export function getRecordedFrames() {
  const { recordedFrames, toReportValue } = window.__VM_TOOLS__;
  return toReportValue(recordedFrames().map(f => f.data));
}
