export function getBlocksInTarget(args, util) {
  const rt = util.target.runtime;
  const targetId = args.TARGET_ID;

  let target;
  if (!targetId || targetId === "stage") {
    target = rt.targets.find(t => t.isStage);
  } else {
    target = rt.targets.find(t => t.id === targetId || t.name === targetId);
  }

  if (!target) return [];

  const blocks = target.blocks._blocks;
  return Object.entries(blocks).map(([id, b]) => ({
    id,
    opcode: b.opcode,
    next: b.next,
    parent: b.parent,
    inputs: Object.keys(b.inputs),
    fields: Object.keys(b.fields),
    topLevel: b.topLevel,
  }));
}