export function queueFn(args, util) {
  init(util);
  queue.push({ fn: get(args.FUNC_NAME)[0], target: util.target, count: 1 });
}
