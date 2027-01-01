export function runMany(args, util) {
  init(util);
  const [fn] = get(args.FUNC_NAME);
  const count = Math.trunc(Number(args.COUNT));
  if (!Number.isFinite(count) || count < 1) return;
  const mode = args.RUN_MODE || fn.defaultRunMode || "now";
  if (mode === "eof") {
    queue.push({ fn, target: util.target, count });
    return;
  }
  return runRepeats(fn, util.target, count, mode === "warp", util.thread);
}
