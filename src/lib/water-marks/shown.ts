/** Whether roads that flood are marked in this picture, with or without one in it, or their list couldn't be had: for the line beside the map. */
export type CrossingsShown = "none" | "some" | "failed";
/** `wanted`: a flood warning or watch reaches into a picture close enough in. Said also where no road in it is marked: whoever zooms in on their own streets and finds none would think them safe. */
export const crossingsState = (wanted: boolean, failed: boolean): CrossingsShown => (failed ? "failed" : wanted ? "some" : "none");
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
