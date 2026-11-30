export function count(args) {
  return get(args.FUNC_NAME)[0].stmts.length;
}
