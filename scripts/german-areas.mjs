#!/usr/bin/env node
/**
 * The coasts, sea areas and lakes that Germany's weather service warns of by their number alone:
 * src/lib/server/data/german-areas.json.gz, their official outlines (© GeoBasis-DE / BKG 2021, modified by the service).
 * One that gets another number is told as an area we can't draw until this runs again, never left out.
 *
 *   node scripts/german-areas.mjs
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const areas = {};
for (const layer of ["Kueste", "Binnenseen"]) {
  const res = await fetch(`https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=dwd:Warngebiete_${layer}&outputFormat=application/json&srsName=EPSG:4326`, { headers: { "User-Agent": "StormCentral" } });
  if (!res.ok) throw new Error(`${layer}: ${res.status}`);
  const { features, numberMatched } = await res.json();
  if (!features.length || features.length !== numberMatched) throw new Error(`${layer}: ${features.length} of ${numberMatched}`);
  for (const { properties, geometry } of features) areas[properties.WARNCELLID] = { name: properties.NAME, polygons: geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates };
}
const packed = gzipSync(JSON.stringify(areas), { level: 9 });
writeFileSync(path.join(import.meta.dirname, "../src/lib/server/data/german-areas.json.gz"), packed);
console.log(`${Object.keys(areas).length} areas, ${packed.length} bytes`);
