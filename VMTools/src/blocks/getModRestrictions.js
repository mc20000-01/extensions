export function getModRestrictions(args) {
  const { restrictionsFor, toReportValue } = window.__VM_TOOLS__;
  return toReportValue(restrictionsFor(args.MOD));
}
