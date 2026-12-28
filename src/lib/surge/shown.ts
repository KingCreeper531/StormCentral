/** Squares of the surge map in the last view that didn't load, for the key beside the map: an empty square mustn't pass for "no water". */
let failed = 0;
const listeners = new Set<() => void>();
export function setSurgeFailed(n: number) {
  if (n === failed) return;
  failed = n;
  for (const l of listeners) l();
}
export const surgeFailed = () => failed;
export function onSurgeFailed(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
