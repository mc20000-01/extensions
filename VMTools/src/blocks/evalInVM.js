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

    // Use Function constructor for safer eval
    const fn = new Function(...Object.keys(context), `"use strict"; return (${code});`);
    return fn(...Object.values(context));
  } catch (e) {
    return { error: e.message };
  }
}