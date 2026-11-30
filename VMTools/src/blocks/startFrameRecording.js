export function startFrameRecording(args, util) {
  const { rt, captureCanvas } = window.__VM_TOOLS__;
  const fps = args.FPS || 30;
  const maxFrames = args.MAX || 300;

  const { recordedFrames, setRecorder } = window.__VM_TOOLS__;

  recordedFrames.length = 0;

  const interval = 1000 / fps;
  let lastTime = 0;

  const recorder = setInterval(() => {
    const now = rt.getTimer?.() || Date.now();
    if (now - lastTime >= interval) {
      const frame = captureCanvas("png");
      if (frame) {
        recordedFrames.push({ time: now, data: frame });
        if (recordedFrames.length >= maxFrames) {
          clearInterval(recorder);
          setRecorder(null);
        }
      }
      lastTime = now;
    }
  }, interval);

  setRecorder(recorder);
}