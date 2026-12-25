/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
// Trial: a storm's rotation followed in 3D, played back as a live run would have had it. ?id= &look=light|dark &t=minutes &z= &p= &b= &path=1
import { Map as Ml, addProtocol, setWorkerUrl } from "maplibre-gl";
import { startOwnMap } from "../../src/components/map/own-map-protocol";
import { ownStyle, type OwnLook } from "../../src/lib/own-map/style";
import { areaAhead, inside, RADII, radiusAt } from "../../src/lib/pro/rotation/ahead";
import { beamAt, FT_PER_KM, KM_PER_MILE } from "../../src/lib/pro/rotation/beam";
import { beamWords, GONE_MIN, leadingWarning, MOSTLY, NOT_SAFE, say, shelterLine, stateOf, tornadoBy, type Facts } from "../../src/lib/pro/rotation/words";
import { placeFrom } from "./measure/place";

setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
const q = new URLSearchParams(location.search), id = (q.get("id") ?? "winterset").replace(/[^a-z0-9-]/g, ""), num = (k: string, d: number) => (q.get(k) ? Number(q.get(k)) : d);
const look = (q.get("look") ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "light" ? "light" : "dark", dark = look === "dark";
document.documentElement.dataset.look = look;
const d = await (await fetch(`/rotation/${id}.json`)).json(), R = { lon: d.radar.at[0], lat: d.radar.at[1] }, radii = RADII;
type Col = { id: number; seen: number; at: [number, number]; km: number; speed: number; motion: [number, number]; debris: boolean; levels: number[][] };
type Frame = { end: number; here: number; follow: number | null; columns: Col[]; picture: string | null };
const frames = d.frames as Frame[], T0 = Math.ceil(Math.max(frames[0]!.here, d.start - 12 * 60_000) / 60_000) * 60_000, T1 = Math.floor((frames.at(-1)!.here + 4 * 60_000) / 60_000) * 60_000;
const DEG = Math.PI / 180, MIN = 60_000;
const clock = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: d.tz, hour: "numeric", minute: "2-digit" }).format(t);
const day = new Intl.DateTimeFormat("en-US", { timeZone: d.tz, dateStyle: "long" }).format(d.start), zone = new Intl.DateTimeFormat("en-US", { timeZone: d.tz, timeZoneName: "short" }).formatToParts(d.start).find((p) => p.type === "timeZoneName")!.value;
/** Km east and north of the radar, by direction and distance. */
const xy = ([lon, lat]: number[]): [number, number] => { const a = R.lat * DEG, b = lat! * DEG, l = (lon! - R.lon) * DEG, s = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(l / 2) ** 2, km = 2 * 6371.0088 * Math.asin(Math.sqrt(s)), az = Math.atan2(Math.sin(l) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l)); return [km * Math.sin(az), km * Math.cos(az)]; };
const ll = (x: number, y: number): [number, number] => { const p = placeFrom(R as any, x, y); return [p.lon, p.lat]; };
const WAY = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const way = (x: number, y: number) => WAY[Math.round(((Math.atan2(x, y) / DEG + 360) % 360) / 45) % 8]!;
const towns = (d.towns as [string, number[]][]).map(([n, p]) => ({ n, p: xy(p) }));
const nearTown = (x: number, y: number) => { if (!towns.length) return `${Math.round(Math.hypot(x, y) / KM_PER_MILE)} miles ${way(x, y)} of the radar`; const t = towns.reduce((a, b) => (Math.hypot(b.p[0] - x, b.p[1] - y) < Math.hypot(a.p[0] - x, a.p[1] - y) ? b : a)), m = Math.hypot(t.p[0] - x, t.p[1] - y) / KM_PER_MILE; return m < 1 ? `at ${t.n}` : `${Math.round(m)} mile${Math.round(m) === 1 ? "" : "s"} ${way(x - t.p[0], y - t.p[1])} of ${t.n}`; };
const ring = (x: number, y: number, km: number, n = 28) => Array.from({ length: n + 1 }, (_, i) => ll(x + km * Math.cos((i * 2 * Math.PI) / n), y + km * Math.sin((i * 2 * Math.PI) / n)));
const poly = (c: number[][], p: object = {}) => ({ type: "Feature", properties: p, geometry: { type: "Polygon", coordinates: [c] } }), line = (c: number[][], p: object = {}) => ({ type: "Feature", properties: p, geometry: { type: "LineString", coordinates: c } }), dot = (c: number[], p: object = {}) => ({ type: "Feature", properties: p, geometry: { type: "Point", coordinates: c } });
const fc = (features: any[]) => ({ type: "FeatureCollection", features });

// Where the survey has the tornado: only known afterwards.
const pathXY = d.path.at.map(xy) as [number, number][], along = [0]; for (let i = 1; i < pathXY.length; i++) along.push(along[i - 1]! + Math.hypot(pathXY[i]![0] - pathXY[i - 1]![0], pathXY[i]![1] - pathXY[i - 1]![1]));
const surveyed = (t: number): [number, number] | null => { const k = d.path.knots as [number, number][], s = t / 1000; if (s < k[0]![0] || s > k.at(-1)![0]) return null; const i = Math.max(1, k.findIndex((x) => x[0] >= s)), a = k[i - 1]!, b = k[i]!, m = ((a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0])) * along.at(-1)!) / k.at(-1)![1]; let j = along.findIndex((x) => x >= m); j = Math.max(1, j < 0 ? along.length - 1 : j); const w = (m - along[j - 1]!) / Math.max(1e-9, along[j]! - along[j - 1]!); return [pathXY[j - 1]![0] + (pathXY[j]![0] - pathXY[j - 1]![0]) * w, pathXY[j - 1]![1] + (pathXY[j]![1] - pathXY[j - 1]![1]) * w]; };
const holds = (g: any, p: number[]) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).some((c: any) => inside(p as [number, number], c[0]));

/** Everything a live run would have known at a moment. */
function knownAt(t: number) {
  const had = frames.filter((f) => f.here <= t), newest = had.at(-1) ?? null;
  const trail: Col[] = []; for (const f of had) { const c = f.columns.find((x) => x.id === f.follow); if (c) trail.push(c); }
  const last = trail.at(-1) ?? null, found = !!newest && !!last && newest.columns.includes(last), age = last ? (t - last.seen) / MIN : null;
  const p = last && xy(last.at), now = p && ([p[0] + last.motion[0] * age!, p[1] + last.motion[1] * age!] as [number, number]);
  const warning = now ? leadingWarning((d.warnings as any[]).filter((w) => w.from <= t && t < w.to && holds(w.shape, ll(...now))).sort((a, b) => b.from - a.from)) : null;
  const facts: Facts = { ageMin: age, found, scanMin: newest ? (t - newest.end) / MIN : null, debris: !!last?.debris && found, warning };
  return { newest, trail, last, now, facts, warning, state: stateOf(facts), others: newest?.columns.filter((c) => c.speed >= 15 && c !== last && !(last && c.id === last.id)) ?? [] };
}
type Known = ReturnType<typeof knownAt>;

startOwnMap(); addProtocol("tall", async ({ url }, stop) => { const r = await fetch(`/rotation/${id}/${url.slice(7)}.pbf`, { signal: stop.signal }); return { data: r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) }; });
const st = ownStyle({ look: look as OwnLook, lang: "en", origin: location.origin }) as any, font = st.layers.find((l: any) => l.layout?.["text-font"]).layout["text-font"];
st.layers = st.layers.filter((l: any) => l.id !== "building" && l.id !== "building_3d");
const INK = dark ? "#ffffff" : "#16181b", BACK = dark ? "#0e0f11" : "#ffffff", COL = dark ? "#ff5fae" : "#b3126c", OTHER = dark ? "#8f96a3" : "#6a717d", RED = dark ? "#ff8a8a" : "#c8102e";
const src = (attribution?: string) => ({ type: "geojson", data: fc([]), ...(attribution && { attribution }) });
const b = d.box, CORNERS = [[b.w, b.n], [b.e, b.n], [b.e, b.s], [b.w, b.s]];
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
Object.assign(st.sources, { echo: { type: "image", url: BLANK, coordinates: CORNERS }, tall: { type: "vector", tiles: ["tall://{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" }, area: src("Radar, survey: NOAA"), tags: src(), track: src(), dots: src(), rings: src(), column: src(), others: src(), warned: src("Warnings: Iowa Environmental Mesonet"), path: src() });
const names = (f: any, size = 14) => ({ "text-font": font, "text-size": size, "text-field": f }), halo = { "text-color": INK, "text-halo-color": BACK, "text-halo-width": 1.8 };
const at = st.layers.findIndex((l: any) => l.type === "symbol");
st.layers.splice(at, 0,
  { id: "echo", type: "raster", source: "echo", paint: { "raster-opacity": dark ? 0.42 : 0.5, "raster-fade-duration": 0 } },
  { id: "warned", type: "line", source: "warned", paint: { "line-color": RED, "line-width": 3 } },
  { id: "area", type: "fill", source: "area", paint: { "fill-color": INK, "fill-opacity": 0.11 } },
  { id: "area-edges", type: "line", source: "area", paint: { "line-color": INK, "line-width": 2, "line-dasharray": [3, 2] } },
  { id: "path", type: "line", source: "path", layout: { visibility: "none", "line-cap": "round" }, paint: { "line-color": dark ? "#7fd1ff" : "#0b5fa8", "line-width": 3 } },
  { id: "track", type: "line", source: "track", paint: { "line-color": COL, "line-width": 3 } },
  { id: "dots", type: "circle", source: "dots", paint: { "circle-radius": 4.5, "circle-color": COL, "circle-stroke-color": BACK, "circle-stroke-width": 1.5, "circle-pitch-alignment": "map" } },
  { id: "rings", type: "line", source: "rings", filter: ["get", "seen"], paint: { "line-color": COL, "line-width": 2.5 } },
  { id: "rings-now", type: "line", source: "rings", filter: ["!", ["get", "seen"]], paint: { "line-color": COL, "line-width": 2.5, "line-dasharray": [2, 1.5] } },
  { id: "tall", type: "fill-extrusion", source: "tall", "source-layer": "buildings", minzoom: 13, paint: { "fill-extrusion-height": ["coalesce", ["get", "h"], 4], "fill-extrusion-color": dark ? "#56688c" : "#cfd6e2", "fill-extrusion-opacity": 0.9 } },
  { id: "others", type: "fill-extrusion", source: "others", paint: { "fill-extrusion-height": ["get", "top"], "fill-extrusion-base": ["get", "low"], "fill-extrusion-color": OTHER, "fill-extrusion-opacity": 0.3 } },
  { id: "column", type: "fill-extrusion", source: "column", paint: { "fill-extrusion-height": ["get", "top"], "fill-extrusion-base": ["get", "low"], "fill-extrusion-color": COL, "fill-extrusion-opacity": 0.7 } });
st.layers.push(
  { id: "tags", type: "symbol", source: "tags", layout: { ...names(["get", "say"]), "text-allow-overlap": true, "text-anchor": ["get", "side"], "text-offset": [0, 0.3] }, paint: halo },
  { id: "warned-name", type: "symbol", source: "warned", layout: { ...names("Tornado Warning", 13), "symbol-placement": "line", "symbol-spacing": 400, "text-offset": [0, -0.9] }, paint: { ...halo, "text-color": RED } });
st.light = { anchor: "map", position: [1.3, 210, 40], intensity: 0.35, color: "#ffffff" };
st.sky = { "sky-color": dark ? "#0b1220" : "#a9c6e8", "horizon-color": dark ? "#1a2740" : "#e6eef7", "fog-color": dark ? "#0b1220" : "#e6eef7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.8 };

const el = (h: string) => { const t = document.createElement("template"); t.innerHTML = h; return t.content; }, $ = <E extends HTMLElement>(s: string) => document.querySelector<E>(s)!;
$("#replay").textContent = `Replay of ${day}. Not now.`;
$("#side").append(el(`<h1>${d.name}</h1><p class="q">${day}, times in ${zone}. A trial, not a warning. The screen shows what a live run would have known at each minute.</p>
<div id="shelter"></div>
<label for="t" id="clock"></label><input id="t" type="range" min="0" max="${(T1 - T0) / MIN}" step="0.5">
<div class="row"><button id="play">Play</button><button id="go">Go there</button><button id="top" aria-pressed="false">From above</button><button id="path" aria-pressed="false">Show the surveyed path</button></div>
<div id="now" aria-live="polite"></div><p class="small">${NOT_SAFE}</p><p class="small">${MOSTLY}</p><p id="survey" class="small" hidden></p>
<h2>What is drawn</h2><ul class="key small"><li><i style="background:${COL}"></i>Rotation in each turn of the radar, as thick as the beam and at its real height. Between the slabs nothing was measured. Paler: worked out or old.</li><li><i style="border:2px solid ${COL}"></i>Where the beam last saw it. Dots: the scans before.</li><li><i style="border:2px dashed ${COL}"></i>Where it should be now, worked out.</li><li><i style="border:2px dashed ${INK}"></i>Where it can go within 5, 10 and 15 minutes.</li><li><i style="background:${OTHER};opacity:.6"></i>Other rotation of 35 mph or more on each side. Weaker ones aren't drawn.</li><li><i style="border:2px solid ${RED}"></i>Tornado Warnings at that minute.</li></ul>
<h2>How well the radar sees it here</h2><p id="beam"></p><table class="small"><tr><th>From the radar</th><th>Beam width</th><th>Lowest height seen</th></tr>${[20, 40, 60, 80].map((m) => { const w = beamAt(m * KM_PER_MILE); return `<tr><td>${m} miles</td><td>${(w.widthKm / KM_PER_MILE).toFixed(1)} miles</td><td>${w.bottomKm * FT_PER_KM < 100 ? "near the ground" : `about ${(Math.round((w.bottomKm * FT_PER_KM) / 100) * 100).toLocaleString("en-US")} feet`}</td></tr>`; }).join("")}</table><p class="q small">Heights are above the radar, for its usual lowest tilt. A tornado is far smaller than the beam. So the radar doesn't see it, only the turning storm.</p>
<details><summary>Every scan in words</summary><ol id="all" class="small"></ol></details>
<h2>Sources</h2><p class="q small">Radar: NOAA NEXRAD ${d.radar.id}. Path and rating: National Weather Service damage survey (preliminary), known only afterwards. Warnings: Iowa Environmental Mesonet. Buildings as they stand today: Overture Maps. Clockwise rotation isn't followed. The debris sign was tried and isn't shown: our rule for it was wrong more often than right.</p>`));

const mph = (m: number[]) => Math.round((Math.hypot(...(m as [number, number])) * 60) / KM_PER_MILE / 5) * 5;
function words(k: Known, t: number): { title: string; lines: string[]; shelter: string | null } {
  const s = say(k.facts), lines = [...s.lines];
  if (k.now && k.facts.ageMin! <= GONE_MIN && k.state !== "no data") {
    const [x, y] = k.now, m = k.last!.motion, ahead: [number, number] = [x + m[0] * 15, y + m[1] * 15], r = radiusAt(radii, k.last!.km, k.facts.ageMin! + 15) / KM_PER_MILE;
    lines.push(`It is ${nearTown(x, y)}, ${Math.round(Math.hypot(x, y) / KM_PER_MILE)} miles from the radar. The turning wind there: about ${Math.round((k.last!.speed * 2.23694) / 5) * 5} mph on each side, averaged over the beam.`);
    lines.push(`${mph(m) < 5 ? "It hardly moves" : `It moves ${way(m[0], m[1])} at about ${mph(m)} mph`}. In 15 minutes it can be anywhere within ${Math.round(r)} miles of a place ${nearTown(...ahead)}.`);
  }
  if (k.others.length) lines.push(`${k.others.length} other rotation${k.others.length === 1 ? "" : "s"} of 35 mph or more in this part of the map.`);
  void t;
  return { ...s, lines };
}

const map = new Ml({ container: "map", style: st, center: [0, 0], zoom: num("z", innerWidth < 760 ? 8.3 : 9.6), pitch: num("p", 62), bearing: num("b", -20), maxPitch: 75, attributionControl: { compact: innerWidth < 760 }, canvasContextAttributes: { antialias: true, preserveDrawingBuffer: q.has("shot") } });
(window as any).map = map; map.on("error", (e) => console.log("maperr", String(e.error).slice(0, 160)));
const set = (s: string, f: any[]) => (map.getSource(s) as any).setData(fc(f)), slide = $<HTMLInputElement>("#t");
let picture: string | null = null, spoken = "";
const time = () => T0 + Number(slide.value) * MIN;
function show(loaded = true) {
  const t = time(), k = knownAt(t), w = words(k, t), drawn = k.state === "measured" || k.state === "worked out" || k.state === "old";
  $("#clock").textContent = clock(t) + (t % MIN ? " and a half" : ""); slide.setAttribute("aria-valuetext", clock(t));
  const said = `<h2>${w.title}</h2>${w.lines.map((x) => `<p>${x}</p>`).join("")}`; if (said !== spoken) $("#now").innerHTML = spoken = said;
const top = shelterLine(!!w.shelter, (d.warnings as any[]).filter((x) => x.from <= t && t < x.to).length); $("#shelter").className = top.warned ? "" : "none"; $("#shelter").textContent = `${top.warned ? "At this minute of the replay: " : ""}${top.text}`;
  $("#beam").textContent = k.last ? beamWords(k.last.km) : "";
  const real = surveyed(t); $("#survey").textContent = !real ? "The survey has no tornado on the ground at this minute." : k.now && drawn ? `Known only afterwards: the survey has the tornado ${(Math.hypot(real[0] - k.now[0], real[1] - k.now[1]) / KM_PER_MILE).toFixed(1)} miles from where the picture has the rotation now.` : "Known only afterwards: the survey has a tornado on the ground now. The picture shows no rotation for it.";
  if (!loaded) return;
  const rings = [], tags = [], area = [], slabs: any[] = [], other: any[] = [];
  const stack = (c: Col, dx: number, dy: number, to: any[]) => { for (const l of c.levels) { const [x, y] = xy(l); to.push(poly(ring(x + dx, y + dy, l[4]! / 2000), { low: l[2], top: l[3] })); } };
  if (drawn) { const p = xy(k.last!.at), [x, y] = k.now!;
    stack(k.last!, x - p[0], y - p[1], slabs);
    const wide = Math.max(1, k.last!.levels[0]![4]! / 2000); rings.push(poly(ring(...p, wide), { seen: true }), poly(ring(x, y, wide), { seen: false }));
    // The place that was measured always carries its time.
    tags.push(dot(ll(p[0], p[1] - wide), { say: `${k.facts.ageMin! < 0.75 ? "seen now" : `seen ${clock(k.last!.seen)}`}`, side: "top" }));
    const m = k.last!.motion, v = Math.max(1e-6, Math.hypot(...m));
    for (const min of [15, 10, 5]) { const g = areaAhead({ x: p[0], y: p[1], ageMin: k.facts.ageMin!, motion: { east: m[0], north: m[1] } }, min, radii); area.push(poly(g.map(([a, c]) => ll(a, c)))); const lead = k.facts.ageMin! + min, r = radiusAt(radii, k.last!.km, lead); tags.push(dot(ll(p[0] + m[0] * lead + (m[0] / v) * r, p[1] + m[1] * lead + (m[1] / v) * r), { say: `${min} min`, side: "center" })); }
  }
  for (const c of k.others) stack(c, 0, 0, other);
  const parts: Col[][] = []; for (const c of k.trail) (parts.at(-1)?.at(-1)?.id === c.id ? parts.at(-1)! : (parts.push([]), parts.at(-1)!)).push(c);
  set("track", parts.filter((p) => p.length > 1).map((p) => line(p.map((c) => c.at)))); set("dots", k.trail.map((c) => dot(c.at)));
  set("rings", rings); set("tags", tags); set("area", area); set("column", slabs); set("others", other);
  set("warned", (d.warnings as any[]).filter((x) => x.from <= t && t < x.to).map((x) => ({ type: "Feature", properties: {}, geometry: x.shape })));
  map.setPaintProperty("column", "fill-extrusion-opacity", k.state === "measured" ? 0.85 : k.state === "old" ? 0.3 : 0.6);
  map.setPaintProperty("column", "fill-extrusion-color", k.state === "old" ? OTHER : COL);
  if (k.newest?.picture && k.newest.picture !== picture) (map.getSource("echo") as any).updateImage({ url: `/rotation/${id}/${(picture = k.newest.picture)}`, coordinates: CORNERS });
}
slide.value = String(num("t", Math.round((d.start - T0) / MIN) + 10));
const goTo = (o: object = {}) => { const k = knownAt(time()), p = k.now ? ll(k.now[0] + (k.last!.motion[0] * 9), k.now[1] + k.last!.motion[1] * 9) : d.path.at[0]; map.easeTo({ center: p, ...o }); };
slide.oninput = () => { stop(); show(); };
let playing = 0; const stop = () => { clearInterval(playing); playing = 0; $("#play").textContent = "Play"; $("#now").setAttribute("aria-live", "polite"); };
$("#play").onclick = () => { if (playing) return stop(); if (Number(slide.value) >= Number(slide.max)) slide.value = "0"; $("#play").textContent = "Stop"; $("#now").setAttribute("aria-live", "off"); playing = window.setInterval(() => { slide.value = String(Number(slide.value) + 0.5); show(); if (Number(slide.value) >= Number(slide.max)) stop(); }, 350); };
$("#go").onclick = () => goTo();
$("#top").onclick = () => { const on = $("#top").getAttribute("aria-pressed") !== "true"; $("#top").setAttribute("aria-pressed", String(on)); goTo({ pitch: on ? 0 : 62, bearing: on ? 0 : -20 }); };
const path = (on: boolean) => { $("#path").setAttribute("aria-pressed", String(on)); $("#survey").hidden = !on; map.setLayoutProperty("path", "visibility", on ? "visible" : "none"); }; $("#path").onclick = () => path($("#path").getAttribute("aria-pressed") !== "true");
$("#all").append(...frames.filter((f) => f.here >= T0 - 5 * MIN).map((f) => { const li = document.createElement("li"), k = knownAt(f.here), c = f.columns.find((x) => x.id === f.follow); const by = tornadoBy(k.facts); li.textContent = `Scan of ${clock(f.end)}: ` + (c ? `rotation ${nearTown(...xy(c.at))}, up to ${(Math.round((c.levels.at(-1)![3]! * 3.28084) / 1000) * 1000).toLocaleString("en-US")} feet, about ${Math.round((c.speed * 2.23694) / 5) * 5} mph on each side${c.debris ? ", with a debris sign" : ""}${by === "warning" ? ". The warning there speaks of a confirmed tornado" : ""}.` : "the rotation wasn't found. That doesn't mean nothing is there."); return li; }));
show(false);
{ const k = knownAt(time()); map.jumpTo({ center: k.now ? ll(k.now[0] + k.last!.motion[0] * 9, k.now[1] + k.last!.motion[1] * 9) : d.path.at[0], ...(q.get("lon") ? { center: [num("lon", 0), num("lat", 0)] as [number, number] } : {}) }); }
map.once("load", () => { set("path", [line(d.path.at)]); show(); if (q.get("path")) path(true); map.once("idle", () => { document.title = "ready"; document.documentElement.dataset.ready = "1"; }); });
