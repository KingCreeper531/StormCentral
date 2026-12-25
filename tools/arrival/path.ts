/** The app's own path of each warned storm and its towns: node path.mjs <motion.json> <towns.json> <out.json>. Built with esbuild from the app's code (RESULT.md, "Again"). */
import { readFileSync, writeFileSync } from "node:fs";
import { bearingDeg, geometryContains, haversineKm } from "@/lib/geo";
import { warningArrival } from "@/lib/opening";
import { alongLine, parseEventMotion } from "@/lib/science/storm-motion";
import { coneHalfKm, MIN_PATH_KT, PATH_MINUTES, stormNow, townsInPath } from "@/lib/storm-path";

const [motions, towns, out] = process.argv.slice(2) as [string, string, string];
const all = JSON.parse(readFileSync(towns, "utf8")) as [number, number, string][];
const RAD = Math.PI / 180;
/** Half its width at the storm, and what of the way is added. */
export const CONES: [number, number][] = [1.5, 3, 5, 8, 10].flatMap((a) => [0.2, 0.3, 0.4].map((b): [number, number] => [a, b]));

const rows: unknown[] = [];
const warnings = (JSON.parse(readFileSync(motions, "utf8")) as { t: number; ends: number; motion: string; event: string; geometry: never }[]).map((w, k) => {
  const m = parseEventMotion(w.motion);
  const now = w.t * 1000;
  const until = w.ends * 1000;
  if (!m) return { read: false };
  const starts = stormNow(m, now, alongLine(m.positions));
  const v = (m.speedKt * 1.852) / 60;
  const minutes = Math.min(PATH_MINUTES, Math.max(0, (until - now) / 60_000));
  const near = all.flatMap(([lat, lon, name], i) => (starts.some((s) => Math.abs(s.lat - lat) < 2 && haversineKm(s, { lat, lon }) < v * minutes + 60) || geometryContains(w.geometry, { lat, lon }) ? [{ lat, lon, name: `${name} ${i}`, size: 1, i }] : []));
  const named = new Map(townsInPath(m, near, now, until).map((p) => [p.name, p.minutes]));
  for (const p of near) {
    const inside = geometryContains(w.geometry, p);
    const at = starts.map((s) => {
      const d = haversineKm(s, p);
      const off = (((bearingDeg(s, p) - m.headingDeg + 540) % 360) - 180) * RAD;
      return [d * Math.cos(off), Math.abs(d * Math.sin(off))] as const;
    });
    // As townsInPath, but wider, and as far behind the point as it is wide there.
    const cone = CONES.map(([a, b]) => {
      let best: number | null = null;
      for (const [along, cross] of at) if (along >= -a && cross <= a + b * Math.max(0, along) && along / v <= minutes) best = Math.min(best ?? Infinity, Math.max(0, along / v));
      return m.speedKt < MIN_PATH_KT ? null : best;
    });
    const [along, cross] = [...at].sort((x, y) => Math.max(0, x[1] - coneHalfKm(x[0])) + Math.max(0, -x[0]) - Math.max(0, y[1] - coneHalfKm(y[0])) - Math.max(0, -y[0]))[0]!;
    if (!inside && !named.has(p.name) && cone.every((x) => x == null)) continue;
    rows.push({ w: k, i: p.i, lat: p.lat, lon: p.lon, inside, named: named.get(p.name) ?? null, line: warningArrival({ event: w.event, motion: m, ends: new Date(until).toISOString(), expires: "" } as never, p, now), cone, along, cross });
  }
  return { read: true, kt: m.speedKt, points: m.positions.length, minutes };
});
writeFileSync(out, JSON.stringify({ cones: CONES, warnings, rows }));
console.log(warnings.length, "warnings,", rows.length, "towns near a path or inside an outline");
