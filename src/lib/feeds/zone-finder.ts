/** Which zone an outline of the hazard map is. Only our server knows (server/zone-shapes.ts); without it every alert has just its own outline. */
export interface ZoneFinder {
  /** Which build of the shapes its numbers are of. */
  build: string;
  find(outline: { type: string; coordinates: unknown }): number | null;
}
/** One for the process: Next.js makes a copy of a module for each route. */
const kept = globalThis as { __stormcentralZoneFinder?: ZoneFinder };
export const zoneFinder = () => kept.__stormcentralZoneFinder;
export const setZoneFinder = (f: ZoneFinder | undefined) => void (kept.__stormcentralZoneFinder = f);
