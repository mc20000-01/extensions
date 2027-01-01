export function openCursor(args) {
  return idbGuard(() =>
    idbOpenCursor(
      args.STORE,
      args.DIRECTION,
      args.LOW,
      args.HIGH,
      args.BOUNDS,
    ),
  );
}

export function cursorNext() {
  return idbGuard(() => idbCursorNext());
}

export function cursorDelete() {
  return idbGuard(() => idbCursorDelete());
}

export function cursorClose() {
  return idbGuard(() => {
    idbResetCursor();
    return "";
  });
}

export function cursorDone() {
  return !cursorState.active || cursorState.done;
}

export function cursorKey() {
  return cursorState.active && !cursorState.done
    ? idbFormatValue(cursorState.key)
    : "";
}

export function cursorValue() {
  return cursorState.active && !cursorState.done
    ? idbFormatValue(cursorState.value)
    : "";
}

export function cursorEntry() {
  if (!cursorState.active || cursorState.done) return "";
  return idbFormatJSON({
    key: cursorState.key,
    value: cursorState.value,
  });
}
