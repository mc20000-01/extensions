export function setEmbeddedUrl(args) {
  window.__VM_TOOLS__.setEmbeddedUrl(args.URL);
}

export function bootEmbeddedVM(args) {
  window.__VM_TOOLS__.bootEmbeddedVM(
    args.MOD,
    args.PROJECT,
    args.X,
    args.Y,
    args.W,
    args.H,
    args.VARS,
    args.LISTS,
  );
}

export function runInVM(args, util) {
  return window.__VM_TOOLS__.runInVM(args.MOD, util, args.VARS, args.LISTS);
}

export function bootEmbeddedFractch(args) {
  window.__VM_TOOLS__.bootEmbeddedVM(
    args.MOD,
    args.CODE,
    args.X,
    args.Y,
    args.W,
    args.H,
    args.VARS,
    args.LISTS,
    "fractch",
  );
}

export function embedThisProject(args) {
  window.__VM_TOOLS__.embedCurrentProject(
    args.MOD,
    args.X,
    args.Y,
    args.W,
    args.H,
    args.VARS,
    args.LISTS,
  );
}

export function loadEmbeddedProject(args) {
  window.__VM_TOOLS__.loadEmbeddedProject(args.PROJECT, args.VARS, args.LISTS);
}

export function restartEmbeddedVM() {
  window.__VM_TOOLS__.restartEmbeddedVM();
}

export function stopEmbeddedVM() {
  window.__VM_TOOLS__.stopEmbeddedVM();
}

export function embeddedVMRunning() {
  return Boolean(window.__VM_TOOLS__.embeddedState().running);
}

export function embeddedVMReady() {
  return Boolean(window.__VM_TOOLS__.embeddedState().ready);
}

export function embeddedVMMod() {
  return window.__VM_TOOLS__.embeddedState().mod || "";
}

export function embeddedVMInfo() {
  const { embeddedInfo, toReportValue } = window.__VM_TOOLS__;
  return toReportValue(embeddedInfo());
}

export function embeddedVMLastError() {
  return window.__VM_TOOLS__.embeddedState().lastError || "";
}

export function requestEmbeddedCapture() {
  window.__VM_TOOLS__.requestEmbeddedCapture();
}

export function embeddedStageImage() {
  return window.__VM_TOOLS__.embeddedState().lastCapture || "";
}
