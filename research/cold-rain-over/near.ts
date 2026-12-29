import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { overhead } from "@/lib/storm-eta";
const { now, rows, places } = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const cells = parseNexradAttr({ features: rows.map((properties: any) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
writeFileSync(process.argv[3]!, JSON.stringify(places.map(([lat, lon]: number[]) => { const o = overhead(cells, { lat, lon } as any, now); return [+!!o.near, +!!o.nearRain]; })));
