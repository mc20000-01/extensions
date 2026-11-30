export function inspectTarget(args, util) {
  const rt = util.target.runtime;
  const targetId = args.TARGET_ID;
  const prop = args.PROP;

  let target;
  if (!targetId || targetId === "stage") {
    target = rt.targets.find(t => t.isStage);
  } else {
    target = rt.targets.find(t => t.id === targetId || t.name === targetId);
  }

  if (!target) return null;

  switch (prop) {
    case "blocks":
      return Object.keys(target.blocks._blocks).length;
    case "variables":
      return Object.keys(target.variables);
    case "lists":
      return Object.keys(target.lists);
    case "costumes":
      return target.costumes?.length || 0;
    case "sounds":
      return target.sounds?.length || 0;
    case "position":
      return { x: target.x, y: target.y };
    case "direction":
      return target.direction;
    case "visible":
      return target.visible;
    case "size":
      return target.size;
    case "layer":
      return target.layer;
    case "tempo":
      return target.tempo;
    case "videoState":
      return target.videoState;
    case "all":
      return {
        id: target.id,
        name: target.name,
        isStage: target.isStage,
        isClone: target.isClone,
        blocks: Object.keys(target.blocks._blocks).length,
        variables: Object.keys(target.variables),
        lists: Object.keys(target.lists),
        costumes: target.costumes?.length || 0,
        sounds: target.sounds?.length || 0,
        x: target.x,
        y: target.y,
        direction: target.direction,
        visible: target.visible,
        size: target.size,
        layer: target.layer,
      };
    default:
      return target[prop] ?? null;
  }
}