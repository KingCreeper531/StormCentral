/**
 * Makes public/tornadoes: every tornado of NOAA's Storm Events since 2008, with the damage survey's path where one agrees
 * (the rule is in src/lib/past-tornadoes/match.ts). Run by hand, a few times a year:
 *   npx esbuild scripts/past-tornadoes/main.ts --bundle --platform=node --format=esm --outfile=data/past-tornadoes.mjs && node data/past-tornadoes.mjs
 * It says what came out; look at `sample` (30 to compare by hand) before the files go anywhere.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { BLOCK_M, FEW, packLine, SQUARE, STEP_M, withoutHome, type Packed } from "../../src/lib/past-tornadoes/format";
import { lengths, nearestOn, placeAt, plane, type XY } from "../../src/lib/past-tornadoes/line";
import { joinParts, matchAll, otherWidth, sameLine, type Official, type Survey } from "../../src/lib/past-tornadoes/match";
import { KNOWN } from "../../src/lib/past-tornadoes/known";
import type { LatLon } from "../../src/lib/geo";
import { STATE_ABBR } from "./states";
import { CLOSED_FROM, completeTo, officialYear, surveyOutlines, surveyPaths, surveyPoints, warningsYear, type Entry, type Warned } from "./sources";

const OUT = "public/tornadoes";
const FIRST = 2008;
/** One of the well-known ones is older. Tornado warnings had no outline of their own before October 2007: nothing is said of them there. */
const BEFORE = 2007;
const LAST = Number(process.argv[2] ?? new Date().getUTCFullYear());
/** Outlines smaller than this (4 hectares) may be a handful of homes. */
const SMALL_M2 = 40_000;

/**
 * Looked at by hand and let in against the rule. Moore 2013: the survey's line has no rating, and begins before the
 * official touchdown. Its place, its date and its outlines (EF0 to EF5) agree with the record.
 */
const BY_HAND: { official: number; line: number; outlines: string; why: string }[] = [
  { official: 451537, line: 45542, outlines: "event_id='Newcastle-OKC-Moore' and stormdate>=timestamp '2013-05-20 12:00:00' and stormdate<timestamp '2013-05-21 06:00:00'", why: "Moore 2013" },
];

const min = (t: number) => Math.round(t / 60_000);
const name = (town: string) => town.replace(/^\s*\([^)]*\)\s*/, "").replace(/\bA(R?PT|RPRT)\b/, "Airport").replace(/\bFLD\b/, "Field").toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (_, c: string) => `Mc${c.toUpperCase()}`);
const inside = (p: LatLon, r: readonly LatLon[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i]!.lat > p.lat !== r[j]!.lat > p.lat && p.lon < ((r[j]!.lon - r[i]!.lon) * (p.lat - r[i]!.lat)) / (r[j]!.lat - r[i]!.lat) + r[i]!.lon) c = !c;
  return c;
};

/** Fewer points, none of them more than `tol` metres off (Douglas and Peucker). */
function thin(line: readonly XY[], tol: number): XY[] {
  if (line.length < 3) return [...line];
  const [a, b] = [line[0]!, line.at(-1)!];
  let [far, at] = [0, 0];
  line.forEach((p, i) => {
    const off = nearestOn([a, b], lengths([a, b]), p).off;
    if (off > far) [far, at] = [off, i];
  });
  return far <= tol ? [a, b] : [...thin(line.slice(0, at + 1), tol).slice(0, -1), ...thin(line.slice(at), tol)];
}

/** Since when a place had been under a tornado warning without a break at `t`, and which ones those were. */
function warnedSince(p: LatLon, t: number, all: readonly Warned[]): { since: number | null; keys: string[] } {
  const here = all.filter((w) => inside(p, w.ring));
  let since: number | null = null;
  const keys: string[] = [];
  for (let at = t; ; ) {
    const w = here.filter((x) => x.from <= at && x.to >= at && x.from < (since ?? Infinity)).sort((a, b) => a.from - b.from)[0];
    if (!w) return { since, keys };
    since = at = w.from;
    keys.push(w.key);
  }
}

const report: string[] = [];
const say = (s: string) => (report.push(s), console.log(s));
const surveys = await surveyPaths(LAST);
const points = await surveyPoints(LAST);
const files = new Map<string, Packed[]>();
const sample: { o: Official & { e: Entry }; s: Survey; x: Packed }[] = [];
const total = { all: 0, path: 0, strong: 0, strongPath: 0, unusable: 0, other: 0 };

const known: Packed[] = [];
const looked: string[] = [];
for (let year = BEFORE; year <= LAST; year++) {
  const { parts, unusable } = await officialYear(year);
  const entries = new Map(parts.map((p) => [p.id, p]));
  const whole = joinParts(parts);
  const found = matchAll(whole, surveys);
  for (const h of BY_HAND) {
    const o = whole.find((x) => x.id === h.official);
    if (o) found.set(o, surveys.find((s) => s.id === h.line)!);
  }
  const warned = year < FIRST ? [] : await warningsYear(year);
  const byDay = new Map<number, Warned[]>();
  for (const w of warned) for (let d = Math.floor(w.from / 86_400_000); d <= Math.floor(w.to / 86_400_000); d++) byDay.set(d, [...(byDay.get(d) ?? []), w]);

  // To look at by hand (SAME in match.ts): parts that may be one tornado, where the number of dead or hurt hangs on it.
  for (const a of whole)
    for (const b of whole)
      if (a !== b && (a.killed || a.hurt || b.killed || b.hurt) && Math.abs(b.from - a.to) <= 15 * 60_000 && b.from >= a.from && Math.hypot(...plane(a.end).to(b.start)) <= 6000 && a.parts.at(-1)!.county !== b.parts[0]!.county)
        looked.push(`${year}: ${a.parts.at(-1)!.id} and ${b.id}`);
  for (const o of whole) {
    const e = entries.get(o.id)!;
    const hand = BY_HAND.find((h) => h.official === o.id);
    const s = found.get(o);
    const x: Packed = {
      i: o.id,
      n: name(e.town),
      g: STATE_ABBR[e.state] ?? "",
      z: e.zone,
      d: [min(o.from), min(o.to)],
      r: o.rating,
      l: o.miles < 0.1 ? o.miles : Math.round(o.miles * 10) / 10,
      w: Math.round(o.yards),
      a: [o.start.lat, o.start.lon, o.end.lat, o.end.lon].map((v) => Math.round(v * 1e5)) as Packed["a"],
      k: [],
    };
    if (o.killed || o.hurt) {
      x.h = o.killed! > 1 ? 3 : o.killed ? 2 : 1;
      x.c = [o.killed ?? 0, o.hurt ?? 0];
    }
    let where: ((t: number) => LatLon) | null = null;
    let touched: LatLon[] = [o.start, o.end];
    if (s) {
      let geo = plane(s.line[0]!);
      let line = s.line.map(geo.to);
      let along = lengths(line);
      if (hand) {
        // Only the official part.
        const [a, b] = [nearestOn(line, along, geo.to(o.start)).s, nearestOn(line, along, geo.to(o.end)).s];
        const cut = [placeAt(line, along, a), ...line.filter((_, i) => along[i]! > a && along[i]! < b), placeAt(line, along, b)].map(geo.from);
        geo = plane(cut[0]!);
        line = cut.map(geo.to);
      }
      line = thin(line, 12);
      along = lengths(line);
      const long = along.at(-1)!;
      const known: [number, number][] = [[0, min(o.from)], ...o.parts.slice(1).map((p): [number, number] => [Math.round(nearestOn(line, along, geo.to(p.start)).s), min(p.from)]), [Math.round(long), min(o.to)]];
      // Two moments in the same minute, or a county line that lies behind the one before, say nothing about its way.
      const moments = [known[0]!];
      for (const [m, t] of known.slice(1, -1)) if (m > moments.at(-1)![0] && t > moments.at(-1)![1] && m < long && t < min(o.to)) moments.push([m, t]);
      moments.push(known.at(-1)!);
      x.p = packLine(line.map(geo.from));
      x.t = moments;
      where = (t) => {
        const i = Math.max(1, moments.findIndex((m) => m[1] >= min(t)));
        const [a, b] = [moments[i - 1]!, moments[i]!];
        return geo.from(placeAt(line, along, a[0] + ((b[0] - a[0]) * (min(t) - a[1])) / Math.max(1, b[1] - a[1])));
      };
      touched = line.map(geo.from);
      const other = otherWidth(o.yards, s.yards);
      if (other) {
        x.v = other;
        total.other++;
      }

      const day = Math.floor(o.from / 86_400_000);
      const reach = Math.max((o.yards * 0.9144) / 2, 60) + 150;
      // Other tornadoes of those days that came by here: a point nearer to one of their paths is theirs.
      const others = surveys
        .filter((l) => l.id !== s.id && l.rating > -2 && l.line.length > 1 && Math.abs(l.from - o.from) < 86_400_000 && Math.abs(l.line[0]!.lat - o.start.lat) < 3 && !sameLine(l, s))
        .map((l) => ({ line: l.line.map(geo.to) }))
        .filter((l) => l.line.some((p) => nearestOn(line, along, p).off < 20_000))
        .map((l) => ({ ...l, along: lengths(l.line) }));
      const near = [-1, 0, 1]
        .flatMap((d) => points.get(day + d) ?? [])
        // One rated above the whole tornado belongs to another.
        .filter((q) => Math.abs(q.at.lat - o.start.lat) < 3 && q.rating <= o.rating)
        .map((q) => ({ rating: q.rating, xy: geo.to(q.at) }))
        .map((q) => ({ ...q, ...nearestOn(line, along, q.xy) }))
        .filter((q) => q.off <= reach)
        .filter((q) => !others.some((l) => nearestOn(l.line, l.along, q.xy).off < q.off));
      const n = Math.min(400, Math.max(1, Math.round(long / 1000)));
      x.s = Array.from({ length: n }, (_, i) => {
        const here = near.filter((q) => Math.min(n - 1, Math.floor((q.s / long) * n)) === i);
        return here.length < FEW ? "." : String(Math.max(...here.map((q) => q.rating)));
      }).join("");
      if (!/\d/.test(x.s)) delete x.s;
      else
        x.q = Array.from({ length: n }, (_, i) => {
          const here = near.filter((q) => Math.min(n - 1, Math.floor((q.s / long) * n)) === i);
          if (here.length < FEW) return [0, 0];
          const sides: [number, number] = [0, 0];
          for (const q of here) {
            const [a, b] = [placeAt(line, along, Math.max(0, q.s - 5)), placeAt(line, along, Math.min(long, q.s + 5))];
            const left = (b[0] - a[0]) * (q.xy[1] - a[1]) - (b[1] - a[1]) * (q.xy[0] - a[0]) > 0;
            sides[left ? 0 : 1] = Math.max(sides[left ? 0 : 1], q.off);
          }
          return sides.map((v) => Math.max(1, Math.ceil(v / STEP_M)));
        }).flat();
      const blocks = new Map<string, number[]>();
      for (const q of near) {
        const key = `${Math.floor(q.xy[0] / BLOCK_M)},${Math.floor(q.xy[1] / BLOCK_M)}`;
        const c = blocks.get(key) ?? [0, 0, 0, 0, 0, 0];
        c[q.rating]!++;
        blocks.set(key, c);
      }
      const b = [...blocks].sort(([p], [q]) => (p < q ? -1 : 1)).filter(([, c]) => c.reduce((a, v) => a + v, 0) >= FEW).map(([key, c]) => [...key.split(",").map(Number), ...c.slice(0, c.findLastIndex((v) => v > 0) + 1)]);
      if (b.length) x.b = b;
      if (hand) {
        const area = (r: LatLon[]) => Math.abs(r.map(geo.to).reduce((sum, p, i, all) => sum + p[0] * all[(i + 1) % all.length]![1] - all[(i + 1) % all.length]![0] * p[1], 0)) / 2;
        x.o = (await surveyOutlines(hand.outlines)).filter((q) => area(q.ring) >= SMALL_M2).sort((a, c) => a.rating - c.rating).map((q) => [q.rating, packLine(thin(q.ring.map(geo.to), 8).map(geo.from))]);
      }
    }
    // The page would contradict itself.
    const above = Math.max(-1, ...[...(x.s ?? "")].filter((c) => c !== ".").map(Number), ...(x.b ?? []).map((b) => b.length - 3), ...(x.o ?? []).map(([r]) => r));
    if (above > x.r) throw new Error(`${x.i}: EF${above} along the path of a tornado rated ${x.r}`);
    // How long each place had been warned.
    const live = [-1, 0, 1].flatMap((d) => byDay.get(Math.floor(o.from / 86_400_000) + d) ?? []).filter((w, i, all) => all.indexOf(w) === i);
    const used = new Set<string>();
    for (let t = min(o.from); year >= FIRST && t <= (where ? min(o.to) : min(o.from)); t++) {
      const { since, keys } = warnedSince(where ? where(t * 60_000) : o.start, t * 60_000, live);
      x.k.push(since == null ? -1 : t - min(since));
      keys.forEach((q) => used.add(q));
    }
    const drawn = live.filter((w) => w.first && used.has(w.key)).sort((a, c) => a.issued - c.issued);
    if (where && drawn.length) x.u = drawn.map((w) => [min(w.issued), min(w.until), packLine(w.ring)]);

    const kept = withoutHome(x);
    if (KNOWN.some((w) => w.id === x.i)) known.push(kept);
    if (year < FIRST) continue;
    const squares = new Set<string>();
    for (const [i, p] of touched.entries()) {
      const q = touched[i + 1] ?? p;
      const steps = Math.ceil(Math.max(Math.abs(q.lat - p.lat), Math.abs(q.lon - p.lon)) / 0.2) + 1;
      for (let j = 0; j <= steps; j++) squares.add(`${Math.floor((p.lat + ((q.lat - p.lat) * j) / steps) / SQUARE) * SQUARE}_${Math.floor((p.lon + ((q.lon - p.lon) * j) / steps) / SQUARE) * SQUARE}`);
    }
    for (const q of squares) files.set(q, [...(files.get(q) ?? []), kept]);
    total.all++;
    if (s) total.path++;
    if (o.rating >= 2) total.strong++;
    if (o.rating >= 2 && s) total.strongPath++;
    if (s && !hand) sample.push({ o: { ...o, e }, s, x: kept });
  }
  if (year < FIRST) continue;
  total.unusable += unusable;
  const strong = whole.filter((o) => o.rating >= 2);
  say(`${year}: ${whole.length} tornadoes from ${parts.length} entries, ${found.size} with a path (${Math.round((100 * found.size) / whole.length)} %); EF2 and up ${strong.length}, ${Math.round((100 * strong.filter((o) => found.has(o)).length) / Math.max(1, strong.length))} %`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
if (known.length !== KNOWN.length) throw new Error(`only ${known.length} of the well-known tornadoes are in the record`);
writeFileSync(`${OUT}/known.json`, JSON.stringify(known.sort((a, b) => b.d[0] - a.d[0])));
let bytes = 0;
let most = ["", 0] as [string, number];
for (const [square, list] of files) {
  const text = JSON.stringify(list.sort((a, b) => b.d[0] - a.d[0] || a.i - b.i));
  bytes += text.length;
  if (text.length > most[1]) most = [square, text.length];
  writeFileSync(`${OUT}/${square}.json`, text);
}
writeFileSync("src/lib/past-tornadoes/until.json", `${JSON.stringify({ complete: await completeTo(LAST) })}\n`);
writeFileSync(
  `${OUT}/README.md`,
  `Not for building or testing forecasts: these outcomes are closed to them.

Every tornado of NOAA's Storm Events, for the pages of past tornadoes only. Made by scripts/past-tornadoes, not by hand.
Storms since ${new Date(CLOSED_FROM).toISOString().slice(0, 10)} are left out.

No home is singled out, and nothing here may be changed so that one is (withoutHome in src/lib/past-tornadoes/format.ts,
checked over all files by past-tornadoes.test.ts):
- Ratings are counted by block of 200 m and by stretch of about 1 km, only where there are at least three.
- Blocks are only here where at least five touch.
- Where people were hurt or died, a stretch only has a rating when the one before or after has one too, and only when at
  least three are left.
- Where somebody died and the path is up to a mile long, there is no path and no rating, and the place is rounded to about 1 km.
- No comments, photos, names or addresses.
In 3D the map colors no houses on a block or stretch with fewer than ten, and where people were hurt or died on no
stretch with fewer than thirty.
`,
);
writeFileSync(`${OUT}/squares.json`, JSON.stringify([...files.keys()].sort()));
say(`${looked.length} pairs not joined that may be one tornado: ${looked.join("; ")}`);
say(`all: ${JSON.stringify(total)}; ${files.size} files, ${(bytes / 1e6).toFixed(1)} MB, the largest ${most[0]} with ${Math.round(most[1] / 1000)} KB`);

// Thirty to compare by hand, always the same ones for the same data.
let seed = 2026;
const pick = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const thirty = Array.from({ length: 30 }, () => sample.splice(Math.floor(pick() * sample.length), 1)[0]!);
writeFileSync("data/past-tornadoes/sample.json", JSON.stringify(thirty.map(({ o, s, x }) => ({ official: { ...o, parts: o.parts.map((p) => p.id) }, survey: { ...s, line: [s.line[0], s.line.at(-1)] }, packed: x })), null, 1));
writeFileSync("data/past-tornadoes/report.txt", report.join("\n") + "\n");
