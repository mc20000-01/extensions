export function commentReporter(args, util) {
  return args.PASS;
}

export function commentInline(args, util) {
  /* empty */
}

export function commentCblock(args, util) {
  return args.RUN === true || String(args.RUN).toLowerCase() === "true";
}
