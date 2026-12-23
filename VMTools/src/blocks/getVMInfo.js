export function getVMInfo(args) {
  const { vm, rt, currentMod, versionText } = window.__VM_TOOLS__;
  const type = args.INFO_TYPE;

  switch (type) {
    case "version":
      return versionText ? versionText() : Scratch.version || "unknown";
    case "mod":
      return currentMod;
    case "renderer":
      return vm.renderer ? "webgl" : "canvas";
    case "targets":
      return rt.targets.length;
    case "extensions":
      return vm.extensionManager?.getExtensionInfos?.().length || 0;
    case "compiler":
      return rt.compilerOptions?.enabled ? "enabled" : "disabled";
    case "frameCount":
      return rt._frameCount || 0;
    case "timer":
      return rt.getTimer?.() || 0;
    default:
      return "unknown";
  }
}