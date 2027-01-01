export function linuxImage(args) {
  try {
    const result = getLinuxImage(args.TYPE);
    linuxLastError = "";
    return result;
  } catch (err) {
    linuxLastError = errText(err);
    return "";
  }
}

export function linuxPixel(args) {
  try {
    const result = getLinuxPixel(Cast.toNumber(args.X), Cast.toNumber(args.Y));
    linuxLastError = "";
    return result;
  } catch (err) {
    linuxLastError = errText(err);
    return "";
  }
}

export function linuxFrameWidth() {
  try {
    const frame = getLinuxFrame();
    return frame ? frame.width : linuxDisplayWidth;
  } catch (err) {
    linuxLastError = errText(err);
    return 0;
  }
}

export function linuxFrameHeight() {
  try {
    const frame = getLinuxFrame();
    return frame ? frame.height : linuxDisplayHeight;
  } catch (err) {
    linuxLastError = errText(err);
    return 0;
  }
}

export function linuxFrameInfo() {
  try {
    const frame = getLinuxFrame();
    return JSON.stringify({
      width: frame ? frame.width : linuxDisplayWidth,
      height: frame ? frame.height : linuxDisplayHeight,
      hasFrame: Boolean(frame),
    });
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({ width: 0, height: 0, hasFrame: false });
  }
}
