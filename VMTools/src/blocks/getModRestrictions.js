export function getModRestrictions(args) {
  const { modRestrictions } = window.__VM_TOOLS__;
  const mod = args.MOD.toLowerCase().replace("mod", "");
  return modRestrictions[mod] || modRestrictions.scratch3;
}