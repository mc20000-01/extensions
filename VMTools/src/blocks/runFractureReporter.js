export function runFractureReporter(args, util) {
  const { fractureReporters, toReportValue } = window.__VM_TOOLS__;
  const reporter = args.REPORTER;
  const argsStr = args.ARGS;

  let parsedArgs;
  try {
    parsedArgs = JSON.parse(argsStr);
  } catch {
    parsedArgs = String(argsStr).split(",").map(s => s.trim());
  }

  const fn = fractureReporters[reporter];
  if (!fn) {
    return toReportValue({ error: `Unknown reporter: ${reporter}` });
  }

  try {
    return toReportValue(fn(parsedArgs, util));
  } catch (e) {
    return toReportValue({ error: e.message });
  }
}