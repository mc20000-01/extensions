export function clearInDef(args) {
  const [fn] = get(args.FUNC_NAME);
  fn.stmts = [];
  fn.dirty = true;
}