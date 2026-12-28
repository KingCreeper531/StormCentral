/**
 * The radar's map with every layer, and the map library. This file being here means that all of that code is here as
 * well; none of it has run before `start`. Fetching it costs a phone next to nothing, starting it a third of a second.
 */
export function start() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- import() would run it as soon as it's here
  return (require("./radar-map") as typeof import("./radar-map")).RadarMap;
}
