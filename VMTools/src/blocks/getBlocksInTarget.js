export function getBlocksInTarget(args, util) {
  const { rt } = window.__VM_TOOLS__;
  const { findTarget, toReportValue } = window.__VM_TOOLS__;
  const target = findTarget(rt, args.TARGET_ID);

  if (!target) return "";

  const blocks = target.blocks._blocks;
  return toReportValue(
    Object.entries(blocks).map(([id, b]) => ({
      id,
      opcode: b.opcode,
      next: b.next,
      parent: b.parent,
      inputs: Object.keys(b.inputs),
      fields: Object.keys(b.fields),
      topLevel: b.topLevel,
    })),
  );
}
