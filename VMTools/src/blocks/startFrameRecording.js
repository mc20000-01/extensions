export function startFrameRecording(args, util) {
  const { rt, captureCanvas, setRecorder, recordedFrames } = window.__VM_TOOLS__;
  const fps = Math.max(1, Number(args.FPS) || 30);
  const maxFrames = Math.max(1, Math.floor(Number(args.MAX) || 300));
  const frames = recordedFrames();

  frames.length = 0;

  const interval = 1000 / fps;
  let lastTime = 0;

  const recorder = setInterval(() => {
    const now = rt.getTimer?.() || Date.now();
    if (now - lastTime >= interval) {
      const frame = captureCanvas("png");
      if (frame) {
        frames.push({ time: now, data: frame });
        if (frames.length >= maxFrames) {
          clearInterval(recorder);
          setRecorder(null);
        }
      }
      lastTime = now;
    }
  }, interval);

  setRecorder(recorder);
}
