export async function addSprite(args) {
  const buffer = await fetchArrayBuffer(args.URL);
  await vm.addSprite(buffer);
  return "";
}

export async function addCostume(args, util) {
  const targetId = util.target.id;
  const assetName = Cast.toString(args.NAME);
  const blob = await fetchBlob(args.URL);
  const type = inferImageType(blob, args.URL);

  if (!(typeIsBitmap(type) || type === "image/svg+xml")) {
    console.error(`Invalid MIME type: ${type}`);
    return "";
  }

  const isSvg = type === "image/svg+xml";
  const assetType = isSvg ? storage.AssetType.ImageVector : storage.AssetType.ImageBitmap;
  let dataFormat = isSvg ? storage.DataFormat.SVG : storage.DataFormat.PNG;
  if (!isSvg && (type === "image/jpeg" || type === "image/jpg" || type === "image/jfif")) {
    dataFormat = storage.DataFormat.JPG;
  }

  const arrayBuffer = await readAsArrayBuffer(blob);
  const asset = storage.createAsset(
    assetType,
    dataFormat,
    new Uint8Array(arrayBuffer),
    null,
    true,
  );
  const md5ext = `${asset.assetId}.${asset.dataFormat}`;

  await vm.addCostume(
    md5ext,
    {
      asset,
      md5ext,
      name: assetName,
    },
    targetId,
  );
  return "";
}

export async function addSound(args, util) {
  const targetId = util.target.id;
  const assetName = Cast.toString(args.NAME);
  const blob = await fetchBlob(args.URL);
  const buffer = await readAsArrayBuffer(blob);
  const dataFormat = soundDataFormat(blob, args.URL);

  const asset = storage.createAsset(
    storage.AssetType.Sound,
    dataFormat,
    new Uint8Array(buffer),
    null,
    true,
  );

  await vm.addSound(
    {
      asset,
      md5: `${asset.assetId}.${asset.dataFormat}`,
      name: assetName,
    },
    targetId,
  );
  return "";
}

export async function loadAndReplaceSprite(args, util) {
  const target = originalTarget(util);
  if (!target || target.isStage) return "";
  const buffer = await fetchArrayBuffer(args.URL);
  await replaceTarget(target, buffer);
  return "";
}

export async function replaceSprite(args, util) {
  const target = getTargetFromMenu(args.TARGET, util);
  if (!target || target.isStage) return "";
  const buffer = await fetchArrayBuffer(args.URL);
  await replaceTarget(target, buffer);
  return "";
}
