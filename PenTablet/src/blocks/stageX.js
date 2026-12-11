export function stageX() {
  const size = stageSize();
  const x = lastEvent ? lastEvent.x : 0;
  return -size.width / 2 + x * size.width;
}
