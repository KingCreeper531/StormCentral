/** The radar's page. This file being here means that all of its code is here as well; none of it has run before `start` (as radar/radar-map-file). */
export function start() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- import() would run it as soon as it's here
  return (require("./severe-mode") as typeof import("./severe-mode")).SevereMode;
}
