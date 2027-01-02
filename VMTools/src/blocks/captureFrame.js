export function captureFrame(args, util) {
  const { captureCanvas, captureFullscreen } = window.__VM_TOOLS__;
  const format = args.FORMAT;
  const mode = args.MODE;

  let data = null;

  switch (mode) {
    case "canvas":
    case "renderer":
      data = captureCanvas(format);
      break;
    case "fullscreen":
      data = captureFullscreen(format);
      break;
  }

  if (data) {
    util.target.vmTools_lastCapture = data;
  }
}