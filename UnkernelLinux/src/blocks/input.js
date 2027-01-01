export function linuxMouse(args) {
  try {
    doLinuxMouse(args.ACTION, Cast.toNumber(args.X), Cast.toNumber(args.Y));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxKey(args) {
  try {
    doLinuxKey(args.ACTION, args.KEY);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxDeviceOpen(args) {
  try {
    const vm = ensureLinuxVm();
    const device = Cast.toString(args.DEVICE).trim().toLowerCase();
    if (device === "keyboard") {
      return Boolean(vm.evdev && vm.evdev.keyboardOpen);
    }
    if (device === "mouse") {
      return Boolean(vm.evdev && vm.evdev.mouseOpen);
    }
    if (device === "tablet") {
      return Boolean(vm.evdev && vm.evdev.tabletOpen);
    }
    if (device === "display") {
      if (vm.display && vm.display.mode) return true;
      return Boolean(vm.frame && vm.frame());
    }
    return false;
  } catch (err) {
    linuxLastError = errText(err);
    return false;
  }
}

export function linuxPointerXBlock() {
  return linuxPointerX;
}

export function linuxPointerYBlock() {
  return linuxPointerY;
}

export function releaseLinuxInput() {
  try {
    const evdev = getEvdev();
    if (evdev.releaseAll) evdev.releaseAll();
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}
