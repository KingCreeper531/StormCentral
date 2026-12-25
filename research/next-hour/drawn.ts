/**
 * What lies inside the lines as the app draws them: node drawn.mjs <maps of drawn.py> <truth of drawn.py truth>
 * On three sizes of a phone's map over the mainland, at the points of the arrival test where it wasn't there yet.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { areasFor, around } from "../../src/lib/next-hour/edges";
import { GRID, type NextHourKind } from "../../src/lib/next-hour/next-hour";

const [maps, truths] = process.argv.slice(2) as [string, string];
const SIZES = [[2, 3], [5, 7], [14, 17.5]] as const;
const [POINT, PH, PW] = [12, 146, 292];
type Ring = [number, number][];
const within = (rings: Ring[], x: number, y: number) => {
  let inside = false;
  for (const r of rings) for (let i = 1; i < r.length; i++) {
    const [[ax, ay], [bx, by]] = [r[i - 1]!, r[i]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};
const total = new Map<string, number>();
const add = (key: string, n = 1) => total.set(key, (total.get(key) ?? 0) + n);
const days = new Set<string>();
for (const f of readdirSync(maps).filter((n) => n.endsWith(".bin"))) {
  if (!existsSync(`${truths}/${f}`)) continue;
  days.add(f.slice(0, 8));
  const cells = new Uint8Array(readFileSync(`${maps}/${f}`));
  // Two pictures of the points: the strongest of the hour, and of the start; 255 where it can't be judged.
  const truth = new Uint8Array(readFileSync(`${truths}/${f}`));
  for (const [dw, dh] of SIZES)
    for (let west = -125; west < -67; west += dw)
      for (let south = 25; south < 49; south += dh) {
        const view = { west, south, east: west + dw, north: south + dh };
        const points: [number, number, number, number][] = [];
        for (let j = Math.ceil(((GRID.north - view.north) / GRID.cell - POINT / 2) / POINT); j < PH && (GRID.north - view.south) / GRID.cell > j * POINT + POINT / 2; j++)
          for (let i = Math.ceil(((view.west - GRID.west) / GRID.cell - POINT / 2) / POINT); i < PW && (view.east - GRID.west) / GRID.cell > i * POINT + POINT / 2; i++) {
            if (i < 0 || j < 0) continue;
            const [most, start] = [truth[j * PW + i]!, truth[PH * PW + j * PW + i]!];
            if (most !== 255 && start !== 255) points.push([i * POINT + POINT / 2, j * POINT + POINT / 2, most, start]);
          }
        for (const kind of (process.env.KINDS ?? "rain,storms").split(",") as NextHourKind[]) {
          const level = kind === "rain" ? 40 : 70;
          const mine = points.filter((p) => p[3] < level);
          if (!mine.length) continue;
          const a = areasFor(cells, kind, around(view));
          const at = (v: number, o: number) => (v + 0.5 - o) / a.every - 0.5;
          for (const [x, y, most, start] of mine) {
            const [gx, gy] = [at(x, a.x0), at(y, a.y0)];
            const very = within(a.very as Ring[], gx, gy);
            const where = very ? "very" : within(a.likely as Ring[], gx, gy) ? "likely" : a.lone.some(([lx, ly]) => Math.hypot(lx - gx, ly - gy) <= a.circle / 2) ? "circle" : "out";
            const key = `${kind} ${dw}x${dh}`;
            add(`${key} ${where} all`);
            if (most >= level) add(`${key} ${where} came`);
            if (kind === "storms" && most >= 90 && start < 90) add(`${key} ${where} strong`);
          }
        }
      }
}
const n = (k: string) => total.get(k) ?? 0;
console.log(`${days.size} days`);
for (const kind of ["rain", "storms"])
  for (const [dw, dh] of SIZES) {
    const key = `${kind} ${dw}x${dh}`;
    const share = (what: string) => { const [v, l, c, o] = ["very", "likely", "circle", "out"].map((w) => n(`${key} ${w} ${what}`)) as [number, number, number, number]; return `${((100 * (v + l + c)) / (v + l + c + o)).toFixed(0)} % of ${v + l + c + o}`; };
    console.log(`${kind}, view ${dw} x ${dh} degrees: inside a line ${share("came")}${kind === "storms" ? `, strong ones (45 dBZ) ${share("strong")}` : ""}; came inside the dots ${((100 * n(`${key} likely came`)) / n(`${key} likely all`)).toFixed(0)} %, ${kind === "storms" ? `inside the circles ${((100 * n(`${key} circle came`)) / n(`${key} circle all`)).toFixed(0)} % of ${n(`${key} circle all`)}, ` : ""}inside the dashes ${((100 * n(`${key} very came`)) / n(`${key} very all`)).toFixed(0)} %`);
  }
