import { gunzipSync } from "node:zlib";
import { Source } from "../scripts/own-map/source";
import { usSquares } from "../scripts/own-map/squares";
import { readTile } from "../src/lib/own-map/mvt";
const s = await Source.open(process.argv[2]!);
// The country in squares; from random ones, one random tile of zoom 14 each. Seeded, so it can be repeated.
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const cells = usSquares() as unknown as [number, number, number?][]; const cellZoom = Number(process.argv[3]); const t0 = Date.now();
let tiles = 0, all = 0, tall = 0, fl = 0, withRoof = 0, color = 0; const per: [number, number][] = [];
const one = async () => { while (Date.now() - t0 < 60000) { const c = cells[Math.floor(rnd() * cells.length)]!; const [cx, cy] = c.slice(-2) as [number, number]; const k = 2 ** (14 - cellZoom); const x = cx * k + Math.floor(rnd() * k), y = cy * k + Math.floor(rnd() * k);
  const [t] = await s.under(14, [14, x, y]).catch(() => []); tiles++; if (!t) continue; let a = 0, h = 0;
  for (const l of readTile(gunzipSync(t.data), (n) => n === "building")) for (const f of l.features) { if (f.type !== 3) continue; a++; if (Number(f.props.height) > 0) h++; else if (Number(f.props.num_floors) > 0) fl++; if (f.props.roof_shape) withRoof++; if (f.props.facade_color || f.props.roof_color) color++; }
  all += a; tall += h; per.push([a, h]); } };
await Promise.all(Array.from({ length: 12 }, one));
console.log("squares", cells.length, "| tiles looked at", tiles, "| buildings", all, "| height", ((100 * tall) / all).toFixed(1) + "%", "only floors", ((100 * fl) / all).toFixed(1) + "%", "roof shape", ((100 * withRoof) / all).toFixed(2) + "%", "a color", ((100 * color) / all).toFixed(2) + "%", "| in the country about", ((all / tiles) * cells.length * 4 ** (14 - cellZoom) / 1e6).toFixed(0), "million");
process.exit(0);
