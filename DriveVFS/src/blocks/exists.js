export function exists(args) {
  const path = resolvePath(args.PATH);
  if (!path) return false;
  const node = nodes.get(path);
  if (!node) return false;
  const found = findLock(node);
  if (!found) return true;
  if (found.lock.mode === "full") return !!unlockKey(found.lock);
  return true;
}
