/** Whether marks of roads that flood are on the map now, or should be and couldn't be had: for the line beside the map. */
export type CrossingsShown = "none" | "some" | "failed";
let now: CrossingsShown = "none";
const listeners = new Set<() => void>();
export function setCrossingsShown(next: CrossingsShown) {
  if (next === now) return;
  now = next;
  for (const l of listeners) l();
}
export const crossingsShown = () => now;
export function onCrossingsShown(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
