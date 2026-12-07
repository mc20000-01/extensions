export async function keepSprite(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";
  await keepTarget(target);
  return "";
}

export async function keepThisSprite(args, util) {
  const target = originalTarget(util);
  if (!target || target.isStage) return "";
  await keepTarget(target);
  return "";
}

export function removeKeptSprite(args) {
  kept.delete(toText(args.NAME));
  return "";
}

export function clearKeptSprites() {
  kept.clear();
  return "";
}

export function keptSprites() {
  return JSON.stringify(Array.from(kept.keys()));
}

export async function addKeptSprite(args) {
  await addKept(args.NAME);
  return "";
}

export async function addAllKeptSprites() {
  await addAllKept();
  return "";
}

export function saveKeptSprite(args) {
  const entry = kept.get(toText(args.NAME));
  if (!entry) return "";
  const filename = toText(args.FILENAME) || `${entry.name}.sprite3`;
  saveBlob(
    new Blob([entry.data], { type: "application/x.scratch.sprite3" }),
    filename,
  );
  return "";
}
