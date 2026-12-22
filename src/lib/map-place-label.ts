/**
 * Hides the basemap's own name for the place, since the marker already carries it: a condition added to the basemap's
 * place-name layers that leaves out features of that name near the marker. Other towns, and towns of the same name
 * elsewhere, stay. Pure; components/map/layers/user-marker sets it and takes it off again.
 */
import type { LatLon } from "./geo";

type Filter = readonly unknown[];

/** A town's name on the map can stand this far (m) from the point the place was saved as. */
const NEAR_M = 25_000;
/** Where the two tile schemas keep a town's name. */
const NAME_KEYS = ["name:en", "name_en", "name:latin", "name"];

const key = (k: unknown): unknown => (k === "$type" ? ["geometry-type"] : k === "$id" ? ["id"] : ["get", k]);
const isLegacyKey = (x: unknown): x is string => typeof x === "string";

/**
 * A filter in expression syntax. Basemaps still use MapLibre's older one (["==", "class", "city"]), and the two can't
 * be mixed in one filter. Returns null for anything it doesn't know, so nothing is ever hidden by mistake.
 */
export function asExpression(filter: unknown): unknown {
  if (filter == null) return ["literal", true];
  if (!Array.isArray(filter)) return typeof filter === "boolean" ? ["literal", filter] : null;
  const [op, a, ...rest] = filter as [string, unknown, ...unknown[]];
  switch (op) {
    case "all":
    case "any": {
      const parts = filter.slice(1).map(asExpression);
      return parts.some((p) => p === null) ? null : [op, ...parts];
    }
    case "none": {
      const parts = filter.slice(1).map(asExpression);
      return parts.some((p) => p === null) ? null : ["!", ["any", ...parts]];
    }
    case "==":
    case "!=":
    case "<":
    case "<=":
    case ">":
    case ">=":
      return isLegacyKey(a) && !Array.isArray(rest[0]) ? [op, key(a), rest[0]] : filter;
    case "in":
      return isLegacyKey(a) && !(rest.length === 1 && Array.isArray(rest[0])) ? ["in", key(a), ["literal", rest]] : filter;
    case "!in":
      return ["!", ["in", key(a), ["literal", rest]]];
    case "has":
      return filter;
    case "!has":
      return ["!", ["has", a]];
    default:
      return filter;
  }
}

/** `filter` without the place's own name, or null when the filter can't be read (it's left as it is then). */
export function withoutTown(filter: unknown, name: string, at: LatLon): Filter | null {
  const own = asExpression(filter);
  if (own === null || !name) return null;
  const named = ["any", ...NAME_KEYS.map((k) => ["==", ["get", k], name])];
  return ["all", own, ["!", ["all", named, ["<", ["distance", { type: "Point", coordinates: [at.lon, at.lat] }], NEAR_M]]]];
}
