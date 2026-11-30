export function captureFrame(args, util) {
  const { captureCanvas } = window.__VM_TOOLS__;
  const format = args.FORMAT;
  const mode = args.MODE;

  let data = null;

  switch (mode) {
    case "canvas":
    case "renderer":
      data = captureCanvas(format);
      break;
    case "fullscreen":
      // Create a temporary canvas with fullscreen content
      const canvas = document.createElement("canvas");
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawWindow?.(window, 0, 0, canvas.width, canvas.height, "rgba(0,0,0,0)") ||
        ctx.drawImage(document.documentElement, 0, 0, canvas.width, canvas.height);
      if (format === "json") {
        const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
        data = { width: canvas.width, height: canvas.height, data: Array.from(d.data) };
      } else {
        data = canvas.toDataURL(`image/${format}`);
      }
      break;
  }

  if (data) {
    util.target.vmTools_lastCapture = data;
  }
}