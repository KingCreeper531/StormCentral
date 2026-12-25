/** Whether this page is from a version of the app whose files our server no longer has: a part of it can't be had any more. */
let old = false;
const told = new Set<() => void>();

/** Calls `f` once that's known. Returns how to stop. */
export function onOld(f: () => void): () => void {
  told.add(f);
  if (old) f();
  return () => void told.delete(f);
}

export function pageIsOld(): void {
  if (!old) told.forEach((f) => f());
  old = true;
}
