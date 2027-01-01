export function clearOverlay() {
  ensureCanvas();
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  markCanvasCleared();
}
