export function run(args, util) {
  init(util);
  const [fn] = get(args.FUNC_NAME);
  const mode = args.RUN_MODE || fn.defaultRunMode || "now";
  if (mode === "eof") {
    queue.push({ fn, target: util.target });
    return;
  }
  const t = execNow(fn, util.target);
  if (!t) return;
  rt.threads.push(t);
  return new Promise((res) => {
    const chk = () => {
      if (t.status === 4 || !rt.threads.includes(t)) {
        rt.off("AFTER_EXECUTE", chk);
        res();
      }
    };
    rt.on("AFTER_EXECUTE", chk);
  });
}
