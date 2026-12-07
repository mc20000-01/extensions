export function renameSprite(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";
  target.sprite.name = Cast.toString(args.NAME);
  return "";
}

export function deleteSprite(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";
  vm.deleteSprite(target.id);
  return "";
}

export function allSprites() {
  const names = [];
  for (const target of runtime.targets) {
    if (target.isOriginal && !target.isStage) {
      names.push(target.sprite.name);
    }
  }
  return JSON.stringify(names);
}

export async function spriteValue(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";

  const option = Cast.toString(args.EXPORT);
  if (option === "name") return target.sprite.name || "";
  if (option === "JSON") return vm.toJSON(target.id);
  if (option === "dataURI") {
    const blob = await vm.exportSprite(target.id);
    return readAsDataURL(blob);
  }
  return "";
}

export async function saveSprite(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";
  const blob = await vm.exportSprite(target.id);
  const name = target.sprite.name || "sprite";
  saveBlob(blob, toText(args.FILENAME) || `${name}.sprite3`);
  return "";
}
