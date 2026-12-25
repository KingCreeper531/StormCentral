/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
/**
 *   node run.mjs choose <folder> <official.json> <settings.json>
 *   node run.mjs count <folder> <official.json> <settings.json> <counted.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { DebrisLimits } from "../../../src/lib/pro/rotation/debris";
import type { Settings } from "../../../src/lib/pro/rotation/track";
import { ahead, debris, follow, LEADS, load, mark90, quantile, range, share, type Read } from "./count";
import { CORRELATIONS, ECHOES } from "./scans";

const MILE = 1.609344, OFF_KM = 5;
const [, , what, folder, officialFile, settingsFile, outFile] = process.argv as string[];
const reads = load(folder!, what!), official = JSON.parse(readFileSync(officialFile!, "utf8"));
const day = (id: number) => reads.find((r) => r.c.case === id % 10_000)!.c.day;
const tor = reads.filter((r) => r.truth), none = reads.filter((r) => !r.truth);
const far = (r: Read) => r.c.miles >= 40;
const f1 = (x: number) => (x === x ? x.toFixed(1) : "–"), mi = (x: number) => f1(x / MILE), pc = (x: number) => Math.round(100 * x);
/** Scans during the tornado where the followed column is within 5 km of it. */
const held = (rs: Read[], s: Settings, again = false) => rs.flatMap((r) => { const f = follow(r, s, again); return f.steps.map((q) => ({ id: r.c.case, yes: q.error !== null && q.error <= OFF_KM })); });

if (what === "choose") {
  const tries: { s: Settings; y: number; z: number }[] = [];
  for (const least of [10, 12.5, 15]) for (const reach of [3, 4, 5, 6]) for (const misses of [1, 2, 3]) {
    const s = { least, reach, misses, share: 0, over: 15 };
    tries.push({ s, y: share(held(tor, s)), z: share(held(tor, s, true)) });
  }
  const best = Math.max(...tries.map((t) => t.y));
  console.log(tries.map((t) => `${t.s.least} ${t.s.reach} ${t.s.misses}: ${(100 * t.y).toFixed(1)}, beginning again after a loss ${(100 * t.z).toFixed(1)}`).join("\n"));
  const pick = tries.filter((t) => t.y >= best - 0.02).sort((a, b) => b.s.least - a.s.least || a.s.reach - b.s.reach || a.s.misses - b.s.misses)[0]!;
  let s = pick.s;
  const F = tor.map((r) => follow(r, s));
  const ways = [0, 0.25, 0.5, 0.75, 1].flatMap((sh) => (sh ? [10, 15, 20] : [15]).map((over) => {
    const e = ahead(tor, F, { share: sh, over }).map((v) => quantile(v.map((x) => ({ id: x.r.c.case, e: x.e })), 0.5));
    return { sh, over, e, sum: e[1]! + e[2]! + e[3]! };
  }));
  console.log(ways.map((w) => `share ${w.sh} over ${w.over}: ${w.e.map(mi).join(" ")} miles at ${LEADS.join(", ")}; ${w.sum.toFixed(2)}`).join("\n"));
  const low = Math.min(...ways.map((w) => w.sum)), way = ways.filter((w) => w.sum <= low * 1.03).sort((a, b) => a.sh - b.sh || b.over - a.over)[0]!;
  s = { ...s, share: way.sh, over: way.over };
  const G = tor.map((r) => follow(r, s));
  const radii = radiiOf(ahead(tor, G, s));
  const signs = CORRELATIONS.flatMap((correlation) => ECHOES.flatMap((echo) => [15, 20].flatMap((speed) => [0.5, 1, 2].flatMap((area) => [40, 60, 90].map((within) => { const l: DebrisLimits = { correlation, echo, speed, area, within }; return { l, d: debris(reads, s, l, official) }; })))));
  console.log(signs.map(({ l, d }) => `${l.correlation} ${l.echo} ${l.speed} ${l.area} within ${l.within}: tornadoes ${d.right.length} flags ${d.flags} false ${d.bad} of ${d.columns}`).join("\n"));
  const least = Math.min(...signs.map((x) => (x.d.right.length ? x.d.bad : Infinity)));
  const sign = signs.filter((x) => x.d.bad === least).sort((a, b) => b.d.right.length - a.d.right.length || b.l.area - a.l.area || b.l.speed - a.l.speed || b.l.echo - a.l.echo || a.l.correlation - b.l.correlation)[0]!;
  writeFileSync(settingsFile!, JSON.stringify({ follow: s, debris: sign.l, leads: LEADS, radiiKm: radii, cases: { tornadoes: tor.length, without: none.length } }, null, 1) + "\n");
  console.log(readFileSync(settingsFile!, "utf8"));
}

/** The 90% radius at each lead, near and far; never smaller for a later time. */
function radiiOf(a: ReturnType<typeof ahead>) {
  const of = (v: boolean) => a.map((x) => mark90(x.filter((q) => far(q.r) === v).map((q) => ({ id: q.r.c.case, e: q.e })))).map((x, i, all) => +Math.max(...all.slice(0, i + 1).filter((y) => y === y)).toFixed(2));
  return { near: of(false), far: of(true) };
}

const set = JSON.parse(readFileSync(settingsFile!, "utf8")), s: Settings = set.follow;
const F = tor.map((r) => follow(r, s)), N = none.map((r) => follow(r, s)), out: any = { part: what, tornadoes: tor.length, without: none.length };
const line = (name: string, x: unknown) => ((out[name] = x), console.log(name.padEnd(58), typeof x === "string" ? x : JSON.stringify(x)));
const bands: [string, (r: Read) => boolean][] = [["all", () => true], ["5-20 mi", (r) => r.c.band === 0], ["20-40 mi", (r) => r.c.band === 1], ["40-60 mi", (r) => r.c.band === 2], ["60-90 mi", (r) => r.c.band === 3]];
const pcr = (v: { id: number; yes: boolean }[]) => { const [a, b] = range(v, day, share); return `${pc(share(v))} (${pc(a)} to ${pc(b)})`; };
const mir = (v: { id: number; e: number }[], q: number) => { if (!v.length) return "–"; const [a, b] = range(v, day, (x) => quantile(x, q)); return `${mi(quantile(v, q))} (${mi(a)} to ${mi(b)})`; };
console.log("\n== " + what + " ==");
for (const [name, is] of bands) {
  const at = tor.map((r, i) => ({ r, f: F[i]! })).filter(({ r }) => is(r));
  const steps = at.flatMap(({ r, f }) => f.steps.map((q) => ({ id: r.c.case, q })));
  const err = steps.filter((x) => x.q.error !== null && x.q.error < 1e6).map((x) => ({ id: x.id, e: x.q.error! }));
  line(`${name}: tornadoes, scans`, [at.length, steps.length]);
  line(`${name}: a shown column within 5 mi, % of scans`, pcr(steps.map((x) => ({ id: x.id, yes: x.q.found }))));
  line(`${name}: the same 25 km beside the tornado, %`, pc(at.reduce((a, { f }) => a + f.steps.reduce((p, q) => p + q.chance, 0) / Math.max(1, f.steps.length), 0) / Math.max(1, at.length)));
  line(`${name}: first track alone within 5 km, % of scans`, pcr(held(at.map((x) => x.r), s).map((x) => x)));
  line(`${name}: never found`, at.filter(({ f }) => !f.steps.some((q) => q.found)).length);
  line(`${name}: followed column within 5 km, % of scans`, pcr(steps.map((x) => ({ id: x.id, yes: x.q.error !== null && x.q.error <= OFF_KM }))));
  line(`${name}: place off, middle, miles`, mir(err, 0.5));
  line(`${name}: place off, 90 of 100, miles`, mir(err, 0.9));
  line(`${name}: within 1, 2, 3 miles, %`, [1, 2, 3].map((m) => pc(share(err.map((x) => ({ id: x.id, yes: x.e <= m * MILE })))))); 
  line(`${name}: lost at least once`, `${at.filter(({ f }) => f.losses).length} of ${at.filter(({ f }) => f.starts).length}`);
  line(`${name}: jumped to another one`, `${at.filter(({ f }) => f.jumps).length} of ${at.filter(({ f }) => f.starts).length}`);
}
const hours = F.reduce((a, f) => a + (f.steps.length > 1 ? (f.steps.at(-1)!.look.time - f.steps[0]!.look.time) / 3.6e6 : 0), 0);
line("losses an hour on the ground", f1(F.reduce((a, f) => a + f.losses, 0) / hours));
line("without: column found within 10 km", `${N.filter((f) => f.starts).length} of ${none.length}`);
line("without: lost within 30 min", `${N.filter((f) => f.losses).length} of ${N.filter((f) => f.starts).length}`);
line("without: jumped", `${N.filter((f) => f.jumps).length} of ${N.filter((f) => f.starts).length}`);
line("without, warned: found", `${N.filter((f, i) => f.starts && none[i]!.c.warned).length} of ${none.filter((r) => r.c.warned).length}`);
line("shown columns in 60 km, a scan: tornado, without", [F, N].map((v) => f1(v.flatMap((f) => f.steps).reduce((a, q) => a + q.shown.length, 0) / v.flatMap((f) => f.steps).length)));
line("of these with 15 m/s and more", [F, N].map((v) => f1(v.flatMap((f) => f.steps).reduce((a, q) => a + q.shown.filter((t) => t.columns.at(-1)!.speed >= 15).length, 0) / v.flatMap((f) => f.steps).length)));
const max = (v: ReturnType<typeof follow>[]) => v.filter((f) => f.starts).map((f) => Math.max(...f.steps.map((q) => q.column?.speed ?? 0))).sort((a, b) => a - b);
line("strongest while followed, m/s, middle: tornado, without", [max(F), max(N)].map((v) => f1(v[v.length >> 1]!)));

const A = ahead(tor, F, s), B = ahead(tor, F, { share: 0, over: 15 }), C = ahead(none, N, s, true);
const e = (v: (typeof A)[number]) => v.map((x) => ({ id: x.r.c.case, e: x.e }));
LEADS.forEach((lead, i) => {
  const n = new Set(A[i]!.map((x) => x.r.c.case)).size;
  if (!n) return;
  line(`${lead} min ahead: tornadoes, moments`, [n, A[i]!.length]);
  line(`${lead} min ahead: ours, middle; 90 of 100, miles`, `${mir(e(A[i]!), 0.5)}; ${mir(e(A[i]!), 0.9)}`);
  line(`${lead} min ahead: storm's motion alone`, `${mir(e(B[i]!), 0.5)}; ${mir(e(B[i]!), 0.9)}`);
  const diff = A[i]!.map((x, k) => ({ id: x.r.c.case, e: x.e - B[i]![k]!.e }));
  const mean = (v: { id: number; e: number }[]) => { const m = new Map<number, number[]>(); for (const x of v) m.set(x.id, [...(m.get(x.id) ?? []), x.e]); return [...m.values()].reduce((a, y) => a + y.reduce((p, q) => p + q, 0) / y.length, 0) / m.size; };
  const [a, b] = range(diff, day, mean);
  line(`${lead} min ahead: ours minus storm's, mean, miles`, `${(mean(diff) / MILE).toFixed(2)} (${(a / MILE).toFixed(2)} to ${(b / MILE).toFixed(2)})`);
  line(`${lead} min ahead: without, against its own later place`, `${mi(quantile(e(C[i]!), 0.5))}; ${mi(quantile(e(C[i]!), 0.9))} (${new Set(C[i]!.map((x) => x.r.c.case)).size} storms)`);
  for (const [name, is] of [["all", () => true], ["near", (r: Read) => !far(r)], ["far", far]] as const) {
    const v = A[i]!.filter((x) => is(x.r)).map((x) => ({ id: x.r.c.case, yes: x.e <= (far(x.r) ? set.radiiKm.far : set.radiiKm.near)[i] }));
    // Also inside the area that reaches from the column to there.
    const w = A[i]!.filter((x) => is(x.r)).map((x) => ({ id: x.r.c.case, yes: inArea(x, i) }));
    if (v.length) line(`${lead} min ahead: ${name}, in the circle; in the area, %`, `${pcr(v)}; ${pcr(w)}`);
  }
});
function inArea(x: (typeof A)[number][number], i: number) {
  const p = x.r.truth!(x.at.time + x.lead * 60_000)!, R = far(x.r) ? set.radiiKm.far : set.radiiKm.near;
  // Circles growing evenly from one lead to the next.
  for (let t = 0; t <= x.lead + 1e-9; t += 0.25) {
    const k = Math.min(Math.floor(t / 5), Math.max(0, i - 1)), w = t / 5 - k, r = R[k] + (R[Math.min(k + 1, R.length - 1)] - R[k]) * w;
    if (Math.hypot(x.at.x + x.m.east * t - p.x, x.at.y + x.m.north * t - p.y) <= r) return true;
  }
  return false;
}
line("radii of this part, km", radiiOf(A));
const d = debris(reads, s, set.debris, official), strong = tor.filter((r) => /EF[2-5]/.test(r.c.tornado.ef)), near = tor.filter((r) => !far(r));
line("debris: tornadoes with the sign", `${d.right.length} of ${tor.length}; under 40 mi ${near.filter((r) => d.right.includes(r.c.case)).length} of ${near.length}; EF2 and up ${strong.filter((r) => d.right.includes(r.c.case)).length} of ${strong.length}`);
line("debris: signs, false, columns looked at", [d.flags, d.bad, d.columns]);
line("debris: the false ones", d.wrong);

// Age: at every second, since when the newest place that could have been shown was measured.
const ages: { id: number; e: number }[] = [], gaps: { id: number; e: number }[] = [];
reads.forEach((r) => {
  const looks = r.looks, mid = looks.map((l) => (l.low[0]?.time ?? l.time - 15_000));
  for (let k = 1; k < looks.length; k++) {
    if (looks[k]!.time - looks[k - 1]!.time > 15 * 60_000) continue;
    gaps.push({ id: r.c.case, e: (mid[k]! - mid[k - 1]!) / 60_000 });
    // The live pieces hold a sixth of a turn, so the beam's piece ends soon after it passed. Here the whole turn is waited for.
    for (let t = looks[k - 1]!.time + 23_000; t < looks[k]!.time + 23_000; t += 15_000) ages.push({ id: r.c.case, e: (t - mid[k - 1]!) / 60_000 });
  }
});
line("minutes between two looks at the lowest tilt: middle, 90 of 100", [f1(quantile(gaps, 0.5)), f1(quantile(gaps, 0.9))]);
line("age on the screen, minutes: middle, 90 of 100", [f1(quantile(ages, 0.5)), f1(quantile(ages, 0.9))]);
if (outFile) writeFileSync(outFile, JSON.stringify(out, null, 1) + "\n");
