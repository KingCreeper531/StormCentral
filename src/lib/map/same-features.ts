import type { FeatureCollection } from "geojson";

/** Whether two lists draw the same: the very same shapes in the same order, with properties of the same values. */
export function sameFeatures(a: FeatureCollection, b: FeatureCollection): boolean {
  if (a === b) return true;
  if (a.features.length !== b.features.length) return false;
  return a.features.every((f, i) => {
    const g = b.features[i]!;
    if (f === g) return true;
    if (f.geometry !== g.geometry || f.id !== g.id) return false;
    const [p, q] = [f.properties ?? {}, g.properties ?? {}];
    const keys = Object.keys(p);
    return keys.length === Object.keys(q).length && keys.every((k) => p[k] === q[k]);
  });
}
