export function run(args, util) {
  init(util);
  const [fn] = get(args.FUNC_NAME);
  const mode = args.RUN_MODE || fn.defaultRunMode || "now";
  if (mode === "eof") {
    queue.push({ fn, target: util.target, count: 1 });
    return;
  }
  return runRepeats(fn, util.target, 1, mode === "warp", util.thread);
}
