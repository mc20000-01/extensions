export function checkModSupport(args) {
  const { modRestrictions, normalizeMod } = window.__VM_TOOLS__;
  const mod = normalizeMod(args.MOD);
  const feature = args.FEATURE;

  const restrictions = modRestrictions[mod];
  if (!restrictions) return false;

  return restrictions[feature] === true;
}
