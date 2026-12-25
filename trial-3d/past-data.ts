// Trial: past tornadoes from the official damage survey, ready to draw. One file per tornado and the 3D buildings along it.
// Survey: NWS Damage Assessment Toolkit. Times and official sizes: NCEI Storm Events. Warnings: IEM's archive.
import { gunzipSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Source } from "../scripts/own-map/source";
import { readTile, writeTile, type Layer } from "../src/lib/own-map/mvt";
type P = [number, number]; // east, north in metres, or longitude and latitude
const OUT = "./out-3d", SITE = `${OUT}/site`;
const DAT = "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/";
const EF = ["EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
/** Fewer ratings than this, or a smaller outline, could point at one home: they aren't drawn. */
const FEW = 3, SMALL_M2 = 40_000;
const LIST = [
  { id: "moore-2013", name: "Newcastle and Moore, Oklahoma", tz: "America/Chicago", line: 45542, shapes: "event_id='Newcastle-OKC-Moore'", from: "2013-05-20 12:00:00", to: "2013-05-21 06:00:00", official: [451537, 451572], wfo: "KOUN" },
  { id: "andover-2022", name: "Andover, Kansas", tz: "America/Chicago", line: 1482290, shapes: "", from: "2022-04-29 23:00:00", to: "2022-04-30 03:00:00", official: [1016768, 1016769], wfo: "KICT" },
];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = async (u: string) => { let r!: Response; for (let i = 0; i < 4; i++) { if (i || u.includes("iastate")) await wait(1000 + i * 4000); r = await fetch(u, { signal: AbortSignal.timeout(60_000) }); if (r.status < 500 && r.status !== 429) break; } if (!r.ok) throw new Error(`${r.status} ${u}`); const d = (await r.json()) as any; if (d.error) throw new Error(JSON.stringify(d.error)); return d; };
const ask = (l: number, q: Record<string, string>) => json(`${DAT}${l}/query?${new URLSearchParams({ f: "json", outSR: "4326", ...q })}`);

/** Storm Events' yearly file, row by row (quotes hold commas and line breaks). */
async function official(year: number): Promise<Record<string, string>[]> {
  const f = `${OUT}/se-${year}.csv.gz`, dir = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/";
  if (!existsSync(f)) { const n = [...(await (await fetch(dir)).text()).matchAll(new RegExp(`StormEvents_details-ftp_v1.0_d${year}_c\\d+.csv.gz`, "g"))].map((m) => m[0]).sort().at(-1)!; writeFileSync(f, Buffer.from(await (await fetch(dir + n)).arrayBuffer())); }
  const t = gunzipSync(readFileSync(f)).toString("latin1"), rows: string[][] = [[]]; let cell = "", q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]!; if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === ",") { rows.at(-1)!.push(cell); cell = ""; } else if (c === "\n") { rows.at(-1)!.push(cell.replace(/\r$/, "")); cell = ""; rows.push([]); } else cell += c; }
  const [h, ...r] = rows; return r.filter((x) => x.length > 5).map((x) => Object.fromEntries(h!.map((k, i) => [k, x[i]!])));
}
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "20-MAY-13 13:56:00" in "CST-6": Storm Events is in standard time, also in summer. */
const when = (s: string, zone: string) => { const m = /(\d+)-(\w+)-(\d+) (\d+):(\d+)/.exec(s)!; return Date.UTC(2000 + +m[3]!, MON.indexOf(m[2]!), +m[1]!, +m[4]!, +m[5]!) + Number(/-(\d+)/.exec(zone)![1]) * 3_600_000; };

for (const w of LIST.filter((x) => !process.argv[2] || x.id === process.argv[2])) {
  const seg = (await official(Number(w.from.slice(0, 4)))).filter((r) => w.official.includes(Number(r.EVENT_ID))).sort((a, b) => when(a.BEGIN_DATE_TIME!, a.CZ_TIMEZONE!) - when(b.BEGIN_DATE_TIME!, b.CZ_TIMEZONE!));
  if (seg.length !== w.official.length) throw new Error(`${w.id}: official entries ${seg.length}`);
  const line = (await ask(1, { where: `objectid=${w.line}`, outFields: "width,length,efscale,maxwind", returnGeometry: "true" })).features[0];
  let ll: P[] = line.geometry.paths[0]; const lat0 = ll[0]![1], K = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const m = ([a, b]: P): P => [(a - ll0[0]) * K, (b - ll0[1]) * 110574], back = ([x, y]: P): P => [+(ll0[0] + x / K).toFixed(6), +(ll0[1] + y / 110574).toFixed(6)]; const ll0: P = ll[0]!;
  let xy = ll.map(m); const first = m([+seg[0]!.BEGIN_LON!, +seg[0]!.BEGIN_LAT!]), final = m([+seg.at(-1)!.END_LON!, +seg.at(-1)!.END_LAT!]);
  const d = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (d(xy[0]!, final) < d(xy[0]!, first)) xy = xy.reverse();
  const measure = () => { const s = [0]; for (let i = 1; i < xy.length; i++) s.push(s[i - 1]! + d(xy[i - 1]!, xy[i]!)); return s; }; let S = measure();
  /** Nearest place on the path: metres along it, and how far off. */
  const on = (p: P): [number, number] => { let best: [number, number] = [0, 1e9]; for (let i = 1; i < xy.length; i++) { const a = xy[i - 1]!, b = xy[i]!, L = Math.max(d(a, b), 1e-6), t = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L))), q: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], e = d(p, q); if (e < best[1]) best = [S[i - 1]! + L * t, e]; } return best; };
  const at = (s: number): P => { let i = 1; while (i < S.length - 1 && S[i]! < s) i++; const t = Math.min(1, Math.max(0, (s - S[i - 1]!) / Math.max(S[i]! - S[i - 1]!, 1e-6))), a = xy[i - 1]!, b = xy[i]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  // The survey's line can start before the official touchdown: only the official part is drawn.
  const s0 = on(first), s1 = on(final); { const mid = xy.filter((_, i) => S[i]! > s0[0] && S[i]! < s1[0]); xy = [at(s0[0]), ...mid, at(s1[0])]; S = measure(); } const long = S.at(-1)!;
  const times = [...seg.map((r) => ({ t: when(r.BEGIN_DATE_TIME!, r.CZ_TIMEZONE!), s: on(m([+r.BEGIN_LON!, +r.BEGIN_LAT!]))[0] })), { t: when(seg.at(-1)!.END_DATE_TIME!, seg.at(-1)!.CZ_TIMEZONE!), s: long }]; times[0]!.s = 0;
  if (times.some((x, i) => i && (x.t <= times[i - 1]!.t || x.s <= times[i - 1]!.s))) throw new Error(`${w.id}: times out of order`);
  const width = Math.max(...seg.map((r) => +r.TOR_WIDTH!)) * 0.9144, rating = seg.map((r) => r.TOR_F_SCALE!).sort().at(-1)!;

  // The points: only near the path, only with a rating, and never one by one.
  const raw: { p: P; ef: number }[] = []; let all = 0, homes = 0;
  const box = xy.map(back), pad = 0.03, env = [Math.min(...box.map((q) => q[0])) - pad, Math.min(...box.map((q) => q[1])) - pad, Math.max(...box.map((q) => q[0])) + pad, Math.max(...box.map((q) => q[1])) + pad].join(",");
  for (let o = 0; ; ) { const r = await ask(0, { where: `stormdate>=timestamp '${w.from}' and stormdate<timestamp '${w.to}'`, geometry: env, geometryType: "esriGeometryEnvelope", inSR: "4326", outFields: "efscale,damage_txt", returnGeometry: "true", orderByFields: "objectid", resultOffset: String(o) });
    for (const f of r.features) { const ef = EF.indexOf(f.attributes.efscale?.slice(0, 3)); if (ef < 0) continue; const p = m([f.geometry.x, f.geometry.y]); if (on(p)[1] > width * 0.75 + 150) continue; all++; if (/Resid|Home|Apart/.test(f.attributes.damage_txt ?? "")) homes++; raw.push({ p, ef }); }
    o += r.features.length; if (!r.exceededTransferLimit || !r.features.length) break; }
  const blocks: any[] = []; let rest = raw;
  for (const side of [200]) { const c = new Map<string, typeof raw>(); for (const x of rest) { const k = `${Math.floor(x.p[0] / side)},${Math.floor(x.p[1] / side)}`; c.set(k, [...(c.get(k) ?? []), x]); } rest = [];
    for (const [k, v] of c) { if (v.length < FEW) { rest.push(...v); continue; } const [i, j] = k.split(",").map(Number) as P; const g = side * 0.03; const by = EF.map((_, e) => v.filter((x) => x.ef === e).length);
      blocks.push({ type: "Feature", properties: { n: v.length, ef: Math.max(...v.map((x) => x.ef)), low: Math.min(...v.map((x) => x.ef)), by: by.join(",") }, geometry: { type: "Polygon", coordinates: [[[i * side + g, j * side + g], [(i + 1) * side - g, j * side + g], [(i + 1) * side - g, (j + 1) * side - g], [i * side + g, (j + 1) * side - g], [i * side + g, j * side + g]].map((q) => back(q as P))] } }); } }

  // The survey's own outlines of each rating, else the path in stretches with the strongest rating found there.
  const shapes: any[] = []; const left: Record<string, number> = {};
  if (w.shapes) for (const f of (await ask(2, { where: `${w.shapes} and stormdate>=timestamp '${w.from}'`, outFields: "efscale", returnGeometry: "true" })).features) {
    const ef = EF.indexOf(f.attributes.efscale); if (ef < 0) continue; const r = (f.geometry.rings as P[][]).map((q) => q.map((p) => m([p[0], p[1]]))); const area = Math.abs(r[0]!.reduce((s, p, i, a) => s + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0) / 2);
    if (area < SMALL_M2) { left[EF[ef]!] = (left[EF[ef]!] ?? 0) + 1; continue; } shapes.push({ type: "Feature", properties: { ef, area: Math.round(area) }, geometry: { type: "Polygon", coordinates: r.map((q) => q.map(back)) } }); }
  else { const n = Math.round(long / 1000), step = long / n; for (let i = 0; i < n; i++) { const a = i * step, b = a + step, here = raw.filter((x) => { const [s] = on(x.p); return s >= a && s < b; }); const ef = here.length >= FEW ? Math.max(...here.map((x) => x.ef)) : -1;
      const c: P[] = []; for (let s = a; s <= b + 1; s += step / 10) c.push(at(Math.min(s, long))); const side = (k: number) => c.map((p, j) => { const u = c[Math.max(j - 1, 0)]!, v = c[Math.min(j + 1, c.length - 1)]!, L = Math.max(d(u, v), 1e-6); return [p[0] - ((v[1] - u[1]) / L) * k, p[1] + ((v[0] - u[0]) / L) * k] as P; });
      const ring = [...side(width / 2), ...side(-width / 2).reverse()]; shapes.push({ type: "Feature", properties: { ef, n: here.length }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]!].map(back)] } }); } }
  shapes.sort((a, b) => a.properties.ef - b.properties.ef);

  // Tornado warnings that stood somewhere on the path while it was there or just before.
  const found = new Map<number, any>(); const y = w.from.slice(0, 4);
  for (let k = 0; k <= 3; k++) { const [lo, la] = back(at((long * k) / 3)); const r = await json(`https://mesonet.agron.iastate.edu/json/sbw_by_point.py?lat=${la.toFixed(4)}&lon=${lo.toFixed(4)}&sdate=${w.from.slice(0, 10)}&edate=${w.to.slice(0, 10) === w.from.slice(0, 10) ? w.to.slice(0, 8) + String(+w.to.slice(8, 10) + 1).padStart(2, "0") : w.to.slice(0, 10)}`); for (const x of r.sbws) if (x.phenomena === "TO" && x.significance === "W" && Date.parse(x.issue) < times.at(-1)!.t && Date.parse(x.expire) > times[0]!.t - 3_600_000) found.set(x.eventid, x); }
  const warnings = []; for (const x of [...found.values()].sort((a, b) => a.issue.localeCompare(b.issue))) { const g = (await json(`https://mesonet.agron.iastate.edu/geojson/vtec_event.py?wfo=${w.wfo}&phenomena=TO&significance=W&etn=${x.eventid}&year=${y}&sbw=1`)).features[0].geometry; warnings.push({ issued: Date.parse(x.issue), until: Date.parse(x.expire), shape: g }); }

  const data = { id: w.id, name: w.name, tz: w.tz, rating, widthM: Math.round(width), lengthM: Math.round(long), lengthMi: +seg.reduce((s, r) => s + +r.TOR_LENGTH!, 0).toFixed(1), widthYd: Math.max(...seg.map((r) => +r.TOR_WIDTH!)), outlines: !!w.shapes, path: xy.map(back), along: S.map((x) => Math.round(x)), times: times.map((x) => ({ t: x.t, s: Math.round(x.s) })), shapes, leftOut: left, blocks, ratings: all, homes, alone: rest.length, warnings };
  mkdirSync(`${SITE}/past`, { recursive: true }); writeFileSync(`${SITE}/past/${w.id}.json`, JSON.stringify(data));
  console.log(w.id, rating, `${data.lengthMi} mi official, ${(long / 1609).toFixed(1)} mi drawn, ${data.widthYd} yd (survey's line says ${line.attributes.width})`, "| ends off by", s0[1].toFixed(0), s1[1].toFixed(0), "m | ratings", all, "of homes", homes, "alone", rest.length, "blocks", blocks.length, "| shapes", shapes.length, "too small", left, "| warnings", warnings.map((x) => new Date(x.issued).toISOString().slice(11, 16)).join(" "), "| times", times.map((x) => `${new Date(x.t).toISOString().slice(11, 16)}@${(x.s / 1609).toFixed(1)}`).join(" "), "| KB", (JSON.stringify(data).length / 1000).toFixed(0));

  // Today's buildings, within about 1.5 km of the path.
  if (process.argv.includes("--houses")) { const src = await Source.open("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/buildings.pmtiles"), n = 2 ** 14, want = new Set<string>();
    for (let s = 0; s <= long; s += 300) for (const dx of [-1500, 0, 1500]) for (const dy of [-1500, 0, 1500]) { const p = at(s), [lo, la] = back([p[0] + dx, p[1] + dy]); want.add(`${Math.floor(((lo + 180) / 360) * n)}/${Math.floor(((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n)}`); }
    let b = 0, bytes = 0, known = 0; const jobs = [...want]; await Promise.all(Array.from({ length: 8 }, async () => { for (let k; (k = jobs.pop()); ) { const [x, y] = k.split("/").map(Number) as P; const [t] = await src.under(14, [14, x, y]); if (!t) continue; const out: Layer = { name: "buildings", extent: 4096, features: [] };
      for (const l of readTile(gunzipSync(t.data), (q) => q === "building" || q === "building_part")) { out.extent = l.extent; for (const f of l.features) { if (f.type !== 3 || String(f.props.is_underground).toLowerCase() === "true" || (l.name === "building" && String(f.props.has_parts).toLowerCase() === "true")) continue; const h = Number(f.props.height) || Number(f.props.num_floors) * 3.3 || 0, base = Number(f.props.min_height) || 0; b++; if (h) known++; out.features.push({ ...f, props: { ...(h ? { h: Math.round(h) } : {}), ...(base ? { m: Math.round(base) } : {}) } }); } }
      const a = writeTile([out]); bytes += a.length; mkdirSync(`${SITE}/${w.id}/14/${x}`, { recursive: true }); writeFileSync(`${SITE}/${w.id}/14/${x}/${y}.pbf`, a); } }));
    console.log("  buildings", b, "height known", ((100 * known) / b).toFixed(0) + "%", "tiles", want.size, "KB", (bytes / 1000).toFixed(0)); }
}
process.exit(0);
