export function renameCostume(args, util) {
  const target = util.target;
  const costumeIndex = target.getCostumeIndexByName(Cast.toString(args.COSTUME));
  if (costumeIndex < 0) return "";
  target.renameCostume(costumeIndex, Cast.toString(args.NAME));
  return "";
}

export function renameSound(args, util) {
  const target = util.target;
  const soundIndex = getSoundIndexByName(args.SOUND, util);
  if (soundIndex < 0) return "";
  target.renameSound(soundIndex, Cast.toString(args.NAME));
  return "";
}

export function deleteCostume(args, util) {
  const target = util.target;
  const costumeIndex = target.getCostumeIndexByName(Cast.toString(args.COSTUME));
  if (costumeIndex < 0) return "";
  if (target.sprite.costumes.length > 0) {
    target.deleteCostume(costumeIndex);
  }
  return "";
}

export function deleteSound(args, util) {
  const target = util.target;
  const soundIndex = getSoundIndexByName(args.SOUND, util);
  if (soundIndex < 0) return "";
  if (target.sprite.sounds.length > 0) {
    target.deleteSound(soundIndex);
  }
  return "";
}

export function allCostumes(args, util) {
  const names = [];
  for (const costume of util.target.sprite.costumes) {
    names.push(costume.name);
  }
  return JSON.stringify(names);
}

export function allSounds(args, util) {
  const names = [];
  for (const sound of util.target.sprite.sounds) {
    names.push(sound.name);
  }
  return JSON.stringify(names);
}

export function costumeData(args, util) {
  const target = util.target;
  const attribute = Cast.toString(args.ATTRIBUTE);
  const costumeIndex = target.getCostumeIndexByName(Cast.toString(args.COSTUME));
  if (costumeIndex < 0) return "";

  const costume = target.sprite.costumes[costumeIndex];
  switch (attribute) {
    case "dataURI":
      if (!requireNonPackagedRuntime("dataURI of costume")) return "";
      return costume.asset.encodeDataURI();
    case "index":
      return costumeIndex + 1;
    case "format":
      if (!requireNonPackagedRuntime("format of costume")) return "";
      return costume.asset.assetType.runtimeFormat;
    case "header":
      if (!requireNonPackagedRuntime("header of costume")) return "";
      return costume.asset.assetType.contentType;
    case "asset ID":
      if (!requireNonPackagedRuntime("asset ID of costume")) return "";
      return costume.asset.assetId;
    case "md5":
      return `${costume.asset.assetId}.${costume.asset.dataFormat}`;
    default:
      return "";
  }
}

export function soundData(args, util) {
  const target = util.target;
  const attribute = Cast.toString(args.ATTRIBUTE);
  const soundIndex = getSoundIndexByName(args.SOUND, util);
  if (soundIndex < 0) return "";

  const sound = target.sprite.sounds[soundIndex];
  switch (attribute) {
    case "dataURI":
      if (!requireNonPackagedRuntime("dataURI of sound")) return "";
      return sound.asset.encodeDataURI();
    case "index":
      return soundIndex + 1;
    case "format":
      if (!requireNonPackagedRuntime("format of sound")) return "";
      return sound.asset.assetType.runtimeFormat;
    case "header":
      if (!requireNonPackagedRuntime("header of sound")) return "";
      return sound.asset.assetType.contentType;
    case "asset ID":
      if (!requireNonPackagedRuntime("asset ID of sound")) return "";
      return sound.asset.assetId;
    case "md5":
      return `${sound.asset.assetId}.${sound.asset.dataFormat}`;
    default:
      return "";
  }
}

export function costumeAtIndex(args, util) {
  const index = Math.round(Cast.toNumber(args.INDEX)) - 1;
  const costumes = util.target.sprite.costumes;
  if (index < 0 || index >= costumes.length) return "";
  return costumes[index].name;
}

export function soundAtIndex(args, util) {
  const index = Math.round(Cast.toNumber(args.INDEX)) - 1;
  const sounds = util.target.sprite.sounds;
  if (index < 0 || index >= sounds.length) return "";
  return sounds[index].name;
}

export function reorderCostume(args, util) {
  const index1 = Cast.toNumber(args.INDEX1) - 1;
  const index2 = Cast.toNumber(args.INDEX2) - 1;
  const costumes = util.target.sprite.costumes;
  if (index1 < 0 || index1 >= costumes.length) return "";
  if (index2 < 0 || index2 >= costumes.length) return "";
  util.target.reorderCostume(index1, index2);
  return "";
}

export function reorderSound(args, util) {
  const index1 = Cast.toNumber(args.INDEX1) - 1;
  const index2 = Cast.toNumber(args.INDEX2) - 1;
  const sounds = util.target.sprite.sounds;
  if (index1 < 0 || index1 >= sounds.length) return "";
  if (index2 < 0 || index2 >= sounds.length) return "";
  util.target.reorderSound(index1, index2);
  return "";
}
