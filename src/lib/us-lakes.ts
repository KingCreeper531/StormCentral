/**
 * The United States' part of the Great Lakes, where the National Weather Service warns boats, and an end of Maine the
 * outline (us-outline-exact.ts) is too rough for. Along the border with Canada, to about a kilometre; over the country's
 * own land the lines lie anywhere. The rivers between the lakes aren't in it: the outline has them.
 *
 * Checked on December 24, 2026 against the service's own answers for 126 spots inside, chosen by chance, within
 * some four kilometres of a line: it warns for all of them.
 */
import { geometryContains, type LatLon } from "./geo";

const WATER: [lon: number, lat: number][][] = [
  // Lake Superior
  [[-89.45, 47.99], [-89.27, 48.02], [-88.378, 48.303], [-87.44, 47.94], [-86.462, 47.553], [-85.652, 47.22], [-84.876, 46.9], [-84.8, 46.7], [-84.75, 46.48], [-85.5, 46.3], [-92.4, 46.3], [-92.4, 47.2], [-90.5, 47.9]],
  // Lakes Michigan and Huron
  [[-88.5, 41.5], [-88.5, 46.1], [-84.7, 46.1], [-84.1, 45.9], [-83.6, 45.82], [-82.551, 45.347], [-82.338, 44.44], [-82.138, 43.571], [-82.36, 43.1], [-83, 42.95], [-86, 41.5]],
  // Lake St. Clair
  [[-82.95, 42.36], [-82.86, 42.36], [-82.84, 42.38], [-82.8, 42.42], [-82.76, 42.46], [-82.72, 42.5], [-82.68, 42.54], [-82.66, 42.58], [-82.95, 42.6]],
  // Lake Erie
  [[-83.13, 41.9], [-83.03, 41.83], [-82.69, 41.675], [-82.44, 41.675], [-81.278, 42.209], [-80.247, 42.366], [-79.1, 42.8], [-78.8, 42.6], [-81, 41.3], [-83.6, 41.3], [-83.5, 41.85]],
  // Lake Ontario
  [[-79.1, 43.3], [-79.172, 43.466], [-78.72, 43.625], [-76.82, 43.629], [-76.5, 43.95], [-76.2, 44], [-76, 43.3]],
  // The south of Lubec, Maine, across from Campobello
  [[-67.05, 44.79], [-67.05, 44.89], [-66.985, 44.885], [-66.983, 44.855], [-66.975, 44.848], [-66.972, 44.835], [-66.955, 44.822], [-66.945, 44.812], [-66.945, 44.79]],
];

export const inUsWater = (p: LatLon): boolean => WATER.some((ring) => geometryContains({ type: "Polygon", coordinates: [[...ring, ring[0]!]] }, p));
