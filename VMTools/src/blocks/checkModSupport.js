export function checkModSupport(args) {
  const { modRestrictions } = window.__VM_TOOLS__;
  const mod = args.MOD.toLowerCase().replace("mod", "");
  const feature = args.FEATURE;

  const restrictions = modRestrictions[mod];
  if (!restrictions) return false;

  return restrictions[feature] === true;
}