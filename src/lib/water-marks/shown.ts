/** Whether roads that flood are marked in this picture, none of them is, or their list couldn't be had: for the line beside the map. "none": there is nothing to say. */
export type CrossingsShown = "none" | "some" | "unmarked" | "failed";
/** Something is said also where no road is marked: whoever zooms in on their own streets and finds none would think them safe. `wanted`: a flood warning or watch reaches into a picture close enough in. `coast`: a coastal flood warning does whose text speaks of water on the roads. */
export const crossingsState = ({ wanted, coast, failed, marks }: { wanted: boolean; coast: boolean; failed: boolean; marks: number }): CrossingsShown => (failed ? "failed" : marks ? "some" : wanted || coast ? "unmarked" : "none");

const ROAD = /\b(road(way)?s?|streets?|highways?|route \d+)\b/i;
const UNDER_WATER = /\b(impass[ai]ble|not be passable|flood(s|ed|ing)?|clos(e[sd]?|ures?)|inundat(e[sd]?|ion)|under ?water|submerged|water (on|over))\b/i;
/** Whether a coastal flood warning says of itself that roads go under. One sentence has to say both. */
export const speaksOfRoads = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?]) |\.{3}|\* /)
    .some((s) => ROAD.test(s) && UNDER_WATER.test(s) && !/\bno (road|street)|\bnot expected\b/i.test(s));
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
