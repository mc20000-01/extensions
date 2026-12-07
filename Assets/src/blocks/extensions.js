export async function loadExtension(args) {
  const url = Cast.toString(args.URL);
  if (!(await vm.securityManager.canLoadExtensionFromProject(url))) return "";
  await vm.extensionManager.loadExtensionURL(url);
  return "";
}

export function loadedExtensions() {
  return JSON.stringify(loadedExtensionIDs());
}
