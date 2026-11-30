export function getRuntime(args, util) {
  const rt = util.target.runtime;
  const prop = args.PROP;

  try {
    const keys = prop.split(".");
    let val = rt;
    for (const k of keys) {
      val = val?.[k];
    }
    return val;
  } catch {
    return null;
  }
}