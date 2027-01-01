export function timeThisAvg(args, util) {
  const frame = util.stackFrame;
  if (frame.av === undefined) {
    const n = Math.trunc(Number(args.N));
    frame.avN = n > 0 ? n : 1;
    frame.av = 0;
    frame.avT = nowMs();
    util.startBranch(1, true);
    return;
  }
  frame.av++;
  if (frame.av < frame.avN) {
    util.startBranch(1, true);
    return;
  }
  const ms = (nowMs() - frame.avT) / frame.avN;
  const rec = recOf(String(args.NAME));
  rec.last = ms < 0 ? 0 : ms;
  rec.hasLast = true;
}
