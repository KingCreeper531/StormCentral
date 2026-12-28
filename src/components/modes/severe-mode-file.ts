export { radarMap, radarMapFile } from "../radar/radar-map-code";

/** The radar's page. This file being here means that all of its code is here as well; none of it has run before `start` (as radar/radar-map-file). */
export async function start() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- import() would run it as soon as it's here
  const { SevereMode, mapBeforePage } = require("./severe-mode") as typeof import("./severe-mode");
  await mapBeforePage();
  return SevereMode;
}
