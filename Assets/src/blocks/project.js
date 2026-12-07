export async function openProject(args) {
  const buffer = await fetchArrayBuffer(args.URL);
  await vm.loadProject(buffer);
  return "";
}

export async function openProjectKeeping(args, util) {
  await loadProjectFromURL(args.URL, args.MODE, util);
  return "";
}

export async function loadProjectFromData(args, util) {
  const data = await projectDataFromInput(args.DATA);
  await loadProjectData(data, args.MODE, util);
  return "";
}

export async function saveProject(args) {
  const blob = await vm.saveProjectSb3();
  saveBlob(blob, toText(args.FILENAME) || "project.sb3");
  return "";
}

export async function projectValue(args) {
  const option = Cast.toString(args.EXPORT);
  if (option === "JSON") return vm.toJSON();
  if (option === "base64") {
    const blob = await vm.saveProjectSb3();
    const buffer = await readAsArrayBuffer(blob);
    return bytesToBase64(new Uint8Array(buffer));
  }
  if (option === "dataURI") {
    const blob = await vm.saveProjectSb3();
    return readAsDataURL(blob);
  }
  return "";
}

export function projectInfo(args) {
  const info = counts();
  const option = Cast.toString(args.INFO);
  if (option === "sprites") return info.sprites;
  if (option === "costumes") return info.costumes;
  if (option === "sounds") return info.sounds;
  if (option === "targets") return info.targets;
  if (option === "extensions") return JSON.stringify(info.extensions);
  return "";
}

export function projectJSONAt(args) {
  const text = vm.toJSON();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "";
  }
  return getPath(parsed, args.PATH);
}
