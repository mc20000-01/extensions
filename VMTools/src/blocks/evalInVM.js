export function evalInVM(args, util) {
  const { vm, rt } = window.__VM_TOOLS__;
  const code = args.CODE;

  try {
    // Create a safe evaluation context
    const context = {
      vm,
      rt,
      target: util.target,
      runtime: rt,
      Scratch,
      Math,
      JSON,
      console,
    };

    // Call Function directly to evaluate the expression in the scoped context
    const fn = Function(...Object.keys(context), `"use strict"; return (${code});`);
    return window.__VM_TOOLS__.toReportValue(fn(...Object.values(context)));
  } catch (e) {
    return window.__VM_TOOLS__.toReportValue({ error: e.message });
  }
}