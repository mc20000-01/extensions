export function getRuntime(args, util) {
  const rt = util.target.runtime;
  const prop = String(args.PROP ?? "");

  try {
    const keys = prop.split(".");
    let val = rt;
    for (const k of keys) {
      val = val?.[k];
    }
    return window.__VM_TOOLS__.toReportValue(val);
  } catch {
    return null;
  }
}