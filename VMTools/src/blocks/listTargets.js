export function listTargets(args, util) {
  const rt = util.target.runtime;
  const { toReportValue } = window.__VM_TOOLS__;
  return toReportValue(
    rt.targets.map(t => ({
      id: t.id,
      name: t.name,
      isStage: t.isStage,
      isClone: t.isClone,
    })),
  );
}
