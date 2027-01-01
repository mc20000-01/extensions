// dropdown items for the [F] menu
export function names() {
  return F.size ? [...F.keys()] : [""];
}

export function runModes() {
  return ["now", "eof", "warp"];
}

// palette button
export function make() {
  const n = (prompt("Function name?") || "").trim();
  if (n) get(n);
  vm.extensionManager.refreshBlocks();
}
