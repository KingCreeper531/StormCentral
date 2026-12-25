/** What the hour's light on the ground does to radar's colors (85 % over it, as in the app) and to warnings' lines: every 10 minutes of a winter and a summer day. Prints the worst. */
import { HAZARD_COLORS } from "../../src/lib/alerts";
import { casingFor } from "../../src/lib/map-mark-colors";
import { FAMILIES } from "../../src/lib/radar/products";
import { sunlight, type Rgba } from "./sunlight";

const RADAR = FAMILIES.reflectivity.legend.map((l) => l.color);
const WARNINGS = Object.fromEntries(["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"].map((n) => [n, HAZARD_COLORS[n]!]));
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const over = (top: readonly number[], a: number, under: number[]) => under.map((v, i) => v * (1 - a) + top[i]! * a);
const line = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = (c: number[]) => 0.2126 * line(c[0]!) + 0.7152 * line(c[1]!) + 0.0722 * line(c[2]!);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const lab = (c: number[]) => { const [r, g, b] = c.map(line) as [number, number, number]; const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)]; return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const far = (a: number[], b: number[]) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(...p.map((v, i) => v - q[i]!)); };

for (const [look, grounds] of [["dark", ["#030406", "#080b0a", "#070b12", "#555b69"]], ["light", ["#fafaf8", "#eaf2e9", "#d4dadc", "#ffffff"]]] as const) {
  let shift = [0, ""] as [number, string], next = [1e9, ""] as [number, string]; const today = { next: 1e9, warn: {} as Record<string, number> }; const warn: Record<string, [number, string]> = {};
  for (const day of ["2026-12-21", "2026-06-21"]) for (let m = 0; m < 1440; m += 10) {
    const at = new Date(Date.parse(`${day}T06:00Z`) + m * 60_000); const s = sunlight(at, 41.88, -87.63, { dark: look === "dark" });
    for (const g of grounds) for (const tint of [s.lit, s.shadow ? s.shade : s.lit] as Rgba[]) {
      const now = over(tint, tint[3], hex(g)); const when = `${at.toISOString().slice(5, 16)} on ${g}`;
      RADAR.forEach((c, i) => { const [a, b] = [over(hex(c), 0.85, hex(g)), over(hex(c), 0.85, now)]; const d = far(a, b); if (d > shift[0]) shift = [d, `${c} ${when}`];
        const n = RADAR[i + 1]; if (n) { today.next = Math.min(today.next, far(a, over(hex(n), 0.85, hex(g)))); const e = far(b, over(hex(n), 0.85, now)); if (e < next[0]) next = [e, `${c}/${n} ${when}`]; } });
      for (const [name, c] of Object.entries(WARNINGS)) { const best = (u: number[]) => Math.max(ratio(hex(c), u), ratio(hex(casingFor(c)), u)); const [t, r] = [best(hex(g)), best(now)]; today.warn[name] = Math.min(today.warn[name] ?? 99, t); if (r < (warn[name]?.[0] ?? 99)) warn[name] = [r, when]; } } }
  console.log(`\n${look}: a radar color changes by at most ${shift[0].toFixed(1)} (${shift[1]}); neighbors in the legend are at least ${next[0].toFixed(1)} apart (${next[1]}), today ${today.next.toFixed(1)}`);
  for (const n of Object.keys(warn)) console.log(`  ${n}: line or its edge to the ground at worst ${warn[n]![0].toFixed(2)}:1 (${warn[n]![1]}), today ${today.warn[n]!.toFixed(2)}:1`);
}
