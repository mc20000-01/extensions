export function compileToMod(args, util) {
  const { currentMod, normalizeMod, restrictionsFor, toReportValue } = window.__VM_TOOLS__;
  const targetMod = normalizeMod(args.MOD);
  const restrictions = restrictionsFor(targetMod);

  // This is a simplified compiler that adapts blocks for target mod
  const adaptations = [];

  if (!restrictions.customDropdowns) {
    adaptations.push("Convert dynamic dropdowns to static menus");
  }
  if (!restrictions.dynamicMenus) {
    adaptations.push("Replace dynamic menu items with static arrays");
  }
  if (!restrictions.unsandboxed) {
    adaptations.push("Remove unsandboxed-only features");
  }
  if (!restrictions.compiler) {
    adaptations.push("Disable compiler optimizations");
  }
  if (!restrictions.webGL) {
    adaptations.push("Fallback to canvas2D renderer");
  }

  return toReportValue({
    sourceMod: currentMod,
    targetMod,
    restrictions,
    adaptations,
    compatible: Object.values(restrictions).every(v => v === true || typeof v === "number"),
  });
}
