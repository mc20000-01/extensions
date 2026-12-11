export function stageY() {
  const size = stageSize();
  const y = lastEvent ? lastEvent.y : 0;
  return size.height / 2 - y * size.height;
}
