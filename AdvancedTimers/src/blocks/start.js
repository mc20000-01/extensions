export function start(args) {
  const name = String(args.NAME);
  const rec = recOf(name);
  rec.t0 = nowMs();
  rec.acc = 0;
  rec.running = true;
}
