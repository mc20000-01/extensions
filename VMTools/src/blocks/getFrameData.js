export function getFrameData(args, util) {
  const capture = util.target.vmTools_lastCapture;
  if (!capture) return null;

  const { toReportValue } = window.__VM_TOOLS__;
  const format = args.FORMAT;

  if (typeof capture === "string") {
    // It's a data URL
    if (format === "json") {
      return toReportValue({ dataUrl: capture });
    }
    return capture;
  }

  // It's already JSON
  return toReportValue(capture);
}