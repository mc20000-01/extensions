export function timeThis(args, util) {
  if (util.stackFrame.t === undefined) {
    util.stackFrame.t = nowMs();
    util.startBranch(1, true);
  } else {
    const ms = nowMs() - util.stackFrame.t;
    const rec = recOf(String(args.NAME));
    rec.last = ms < 0 ? 0 : ms;
    rec.hasLast = true;
  }
}
