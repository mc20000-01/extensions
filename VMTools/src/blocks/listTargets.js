export function listTargets(args, util) {
  const rt = util.target.runtime;
  return rt.targets.map(t => ({
    id: t.id,
    name: t.name,
    isStage: t.isStage,
    isClone: t.isClone,
  }));
}