export function runFractureReporter(args, util) {
  const { fractureReporters, currentMod } = window.__VM_TOOLS__;
  const reporter = args.REPORTER;
  const argsStr = args.ARGS;
  const target = args.TARGET;

  let parsedArgs;
  try {
    parsedArgs = JSON.parse(argsStr);
  } catch {
    parsedArgs = argsStr.split(",").map(s => s.trim());
  }

  const fn = fractureReporters[reporter];
  if (!fn) {
    return { error: `Unknown reporter: ${reporter}` };
  }

  try {
    return fn(parsedArgs, util);
  } catch (e) {
    return { error: e.message };
  }
}