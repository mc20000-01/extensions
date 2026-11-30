export function setDefaultRunMode(args) {
  const [fn] = get(args.FUNC_NAME);
  fn.defaultRunMode = args.MODE || "now";
}