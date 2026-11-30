export function stageSize(args) {
  return String(args.DIM).toLowerCase() === "height" ? rt.stageHeight : rt.stageWidth;
}
