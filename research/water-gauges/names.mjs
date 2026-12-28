/**
 * After table.py: the gauges' names as the river service has them (its own list, which names a river once), and all of
 * them as people write them (src/lib/gauge-name.ts). The Iowa archive's say "Bluestone River at Bluestone River at Pipestem".
 *
 *   node research/water-gauges/names.mjs gauges.json tw.json
 *
 * gauges.json: { lid: { name, latitude, longitude } }, from https://api.water.noaa.gov/nwps/v1/gauges, asked for in boxes of a few degrees.
 * tw.json: the values of now with their places (src/lib/feeds/water-temps.ts). Where the two lists put a gauge more than 1 km apart it keeps its own name, more than 10 km and it goes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gaugeName } from "../../src/lib/gauge-name.ts";

const FILE = new URL("../../src/lib/feeds/water-gauges-data.ts", import.meta.url);
const [theirs, now] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const places = new Map(now.data.map((x) => [x.station, x]));
const SAME_KM = 1;
/** Farther apart than this and nobody can say whose water it is: such a gauge is left out. */
const MOST_KM = 10;
const apart = (a, b) => (a && b ? Math.hypot((a.lon - b.longitude) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.latitude) * 111.2 : null);
/** Theirs is now and then only a town. */
const NAMES_WATER = / (at|near|above|below) |River|Creek|Lake|Bay|Reservoir|Canal|Brook|Fork/i;
/** "Cedar River 3 E Cedar River below Div near Landsburg": what stands before the second is where it lies from a town that isn't named. */
const twice = (s) => s.replace(/^((?:\S+ ){0,4}?\S*(?:River|Creek|Lake|Bay|Fork|Canal|Channel|Branch|Run))(?: (?:at|\d[\d.]*(?:Mi)?|[NSEW]{1,3}|-))+ (?=\1\b(?! (?:Lake|Dam|Reservoir|River|Creek|Tailwater|Structure)\b))/i, "");
const tidy = (s) => gaugeName(twice(gaugeName(s.replace(/\b(\d+)([NSEW][nsew]{1,2})\b/g, (_, n, way) => n + way.toUpperCase()))));
writeFileSync(
  FILE,
  readFileSync(FILE, "utf8").replace(/^ {4}(".*"),$/gm, (_, list) => {
    const rows = JSON.parse(list).split("|").flatMap((row) => {
      const [id, name] = [row.slice(0, row.indexOf(" ")), row.slice(row.indexOf(" ") + 1)];
      const km = apart(places.get(id), theirs[id]);
      if (km > MOST_KM) return [];
      return `${id} ${(km !== null && km <= SAME_KM && NAMES_WATER.test(theirs[id].name) ? gaugeName(theirs[id].name) : tidy(name)).replaceAll("|", " ")}`;
    });
    return `    ${JSON.stringify(rows.join("|"))},`;
  }),
);
