// Trial: one past tornado on the 3D map. ?id=moore-2013 &look=light|dark &t=0..1 (place on the slider) &blocks=1 &flat=1 &z= &lon= &lat= &b= &p=
import { LngLatBounds, Map as Ml, Marker, Popup, addProtocol, setWorkerUrl } from "maplibre-gl"; setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
import { ownStyle, type OwnLook } from "../src/lib/own-map/style";
import { startOwnMap } from "../src/components/map/own-map-protocol";
const q = new URLSearchParams(location.search), id = (q.get("id") ?? "moore-2013").replace(/[^a-z0-9-]/g, ""), look = (q.get("look") === "light" ? "light" : "dark") as OwnLook; document.documentElement.dataset.look = look;
const num = (k: string, d: number) => (q.get(k) ? Number(q.get(k)) : d);
const d = await (await fetch(`/past/${id}.json`)).json();
// One hue, from weak to strong, each step told apart by brightness alone; the rating is always written out too.
const EF = look === "dark" ? ["#75411f", "#9a5421", "#bf6a22", "#e58b36", "#f8b566", "#ffe0b0"] : ["#e2964a", "#cf7a30", "#b45c1b", "#924412", "#6c2e0e", "#44190a"], NONE = "#7d838c";
const WIND = ["65 to 85 mph", "86 to 110 mph", "111 to 135 mph", "136 to 165 mph", "166 to 200 mph", "over 200 mph"];
const color = ["match", ["get", "ef"], ...EF.flatMap((c, i) => [i, c]), NONE];
startOwnMap(); addProtocol("tall", async ({ url }, stop) => { const r = await fetch(`/${id}/${url.slice(7)}.pbf`, { signal: stop.signal }); return { data: r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) }; });
const st = ownStyle({ look, lang: "en", origin: location.origin }) as any, font = st.layers.find((l: any) => l.layout?.["text-font"]).layout["text-font"];
st.layers = st.layers.filter((l: any) => l.id !== "building" && l.id !== "building_3d");
const fc = (features: any[]) => ({ type: "geojson", data: { type: "FeatureCollection", features } }), dark = look === "dark";
Object.assign(st.sources, { tall: { type: "vector", tiles: ["tall://{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" }, shapes: { ...fc(d.shapes), attribution: "Damage survey: NOAA's National Weather Service" }, blocks: { ...fc(d.blocks), attribution: "Damage survey: NOAA's National Weather Service" }, path: fc([{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: d.path } }]), warned: fc(d.warnings.map((w: any) => ({ type: "Feature", properties: {}, geometry: w.shape }))) });
const H = ["coalesce", ["get", "h"], 4], halo = { "text-color": dark ? "#fff" : "#16181b", "text-halo-color": dark ? "#0e0f11" : "#fff", "text-halo-width": 1.8 };
const names = (f: any) => ({ "text-font": font, "text-size": 14, "text-field": f });
const at = st.layers.findIndex((l: any) => l.type === "symbol");
st.layers.splice(at, 0,
  { id: "shapes", type: "fill", source: "shapes", paint: { "fill-color": color, "fill-opacity": ["case", ["<", ["get", "ef"], 0], 0.35, 0.72] } },
  { id: "shape-edges", type: "line", source: "shapes", paint: { "line-color": dark ? "#0e0f11" : "#fff", "line-width": 1.5 } },
  { id: "blocks", type: "fill", source: "blocks", layout: { visibility: "none" }, paint: { "fill-color": color, "fill-opacity": 0.8 } },
  { id: "path", type: "line", source: "path", layout: { "line-cap": "round" }, paint: { "line-color": dark ? "#fff" : "#16181b", "line-width": 2, "line-dasharray": [2, 2] } },
  { id: "warned", type: "line", source: "warned", paint: { "line-color": dark ? "#ff8a8a" : "#c8102e", "line-width": 2.5 } },
  { id: "tall", type: "fill-extrusion", source: "tall", "source-layer": "buildings", minzoom: 13, paint: { "fill-extrusion-height": H, "fill-extrusion-base": ["coalesce", ["get", "m"], 0], "fill-extrusion-color": dark ? "#56688c" : "#cfd6e2", "fill-extrusion-opacity": 0.9 } });
st.layers.push(
  { id: "ef", type: "symbol", source: "shapes", filter: [">=", ["get", "ef"], 0], layout: { ...names(["concat", "EF", ["get", "ef"]]), ...(d.outlines ? { "symbol-placement": "line", "symbol-spacing": 260 } : {}) }, paint: halo },
  { id: "block-names", type: "symbol", source: "blocks", minzoom: 13.8, layout: { ...names(["concat", "EF", ["get", "ef"]]), visibility: "none" }, paint: halo },
  { id: "warned-name", type: "symbol", source: "warned", layout: { ...names("Tornado Warning"), "symbol-placement": "line", "symbol-spacing": 500, "text-offset": [0, -1] }, paint: halo });
st.light = { anchor: "map", position: [1.3, 210, 40], intensity: 0.45, color: "#ffffff" };
st.sky = { "sky-color": dark ? "#0b1220" : "#a9c6e8", "horizon-color": dark ? "#1a2740" : "#e6eef7", "fog-color": dark ? "#0b1220" : "#e6eef7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.7 };

const T0 = d.times[0].t, T1 = d.times.at(-1).t, L = d.along.at(-1);
const clock = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: d.tz, hour: "numeric", minute: "2-digit" }).format(t);
const day = new Intl.DateTimeFormat("en-US", { timeZone: d.tz, dateStyle: "long" }).format(T0), zone = new Intl.DateTimeFormat("en-US", { timeZone: d.tz, timeZoneName: "short" }).formatToParts(T0).find((p) => p.type === "timeZoneName")!.value;
/** Metres along the path at a time: known where the official report gives a time, evenly in between. */
const along = (t: number) => { const i = Math.max(1, d.times.findIndex((x: any) => x.t >= t)), a = d.times[i - 1], b = d.times[i]; return a.s + ((b.s - a.s) * (t - a.t)) / (b.t - a.t); };
const place = (s: number): [number, number] => { let i = d.along.findIndex((x: number) => x >= s); i = Math.max(1, i < 0 ? d.along.length - 1 : i); const k = (s - d.along[i - 1]) / Math.max(1, d.along[i] - d.along[i - 1]), a = d.path[i - 1], b = d.path[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
const inside = ([x, y]: number[], g: any) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).some(([r]: any) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y! !== r[j][1] > y! && x! < ((r[j][0] - r[i][0]) * (y! - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; });
/** Since when this place had a tornado warning without a break, at this time. */
const since = (p: number[], t: number) => { let from: number | null = null; for (const w of [...d.warnings].filter((w: any) => inside(p, w.shape)).sort((a: any, b: any) => b.issued - a.issued)) if (w.issued <= (from ?? t) && w.until >= (from ?? t)) from = w.issued; return from; };
const minutes = (ms: number) => { const m = Math.round(ms / 60_000); return `${m} minute${m === 1 ? "" : "s"}`; };
const el = (h: string) => { const t = document.createElement("template"); t.innerHTML = h; return t.content; };
const strongest = d.rating.slice(0, 3), n = (x: number) => x.toLocaleString("en-US"), out = Object.keys(d.leftOut).sort();
const first = d.warnings.length ? Math.min(...d.warnings.map((w: any) => w.issued)) : null;
const early = first == null ? "No Tornado Warning is in the archive for this path." : first < T0 ? `The first Tornado Warning was issued at ${clock(first)}, ${minutes(T0 - first)} before the tornado touched down.` : `The Tornado Warning was issued at ${clock(first)}${first - T0 < 60_000 ? ", the minute the tornado touched down" : `, ${minutes(first - T0)} after the tornado touched down`}.`;
document.querySelector("#side")!.append(el(`<h1>${d.name}</h1><p class="q">${day}, ${clock(T0)} to ${clock(T1)} ${zone}</p>
<dl><dt>Strongest rating</dt><dd>${strongest}</dd><dt>Path</dt><dd>${d.lengthMi} miles long</dd><dt>Widest</dt><dd>${n(d.widthYd)} yards</dd></dl>
<p class="today"><b>Buildings as they stand today.</b> Not those of that day.</p>
<h2 id="when">Where the tornado was</h2><output for="t" id="say"></output><input id="t" type="range" min="0" max="${Math.round((T1 - T0) / 60_000)}" step="1" aria-labelledby="when"><p class="q small" id="how"></p><p id="warn"></p>
<div class="row"><button id="whole">Whole path</button><button id="follow">Go there</button><button id="blocks" aria-pressed="false">Ratings by block</button><button id="flat" aria-pressed="false">Flat map</button></div>
<h2>What the survey found</h2><p class="q small" id="shown">${d.outlines ? "Outlines drawn by the survey team. Inside each one, damage of that rating or stronger was found, not at every building." : "The survey has no outlines here. Each stretch of the path shows the strongest rating found along it, drawn as wide as the tornado was at its widest."}</p>
<ul class="key">${EF.map((c, i) => (i <= Number(strongest[2]) ? `<li><i style="background:${c}"></i><span><b>EF${i}</b> <span class="q">${WIND[i]}</span></span></li>` : "")).reverse().join("")}${d.shapes.some((s: any) => s.properties.ef < 0) ? `<li><i style="background:${NONE}"></i><span class="q">Fewer than three ratings on this stretch</span></li>` : ""}</ul>
<p class="q small">Winds are estimated from the damage, not measured.${out.length ? ` The survey also has small outlines of ${out.join(", ").replace(/, ([^,]*)$/, " and $1")}, each small enough to point at a few buildings. They aren't drawn, so that no home is singled out.` : ""}</p>
<h2>What one can learn</h2><p>${early}</p><p>A warning often leaves only minutes. Know beforehand where you would go: the lowest floor, a small room in the middle, away from windows.</p>
<h2>Sources</h2><p class="q small">Damage survey: NOAA's National Weather Service, Damage Assessment Toolkit (preliminary data). Times, length, width and rating: NOAA's Storm Events Database. Warnings: Iowa Environmental Mesonet.</p>`));
const box = d.path.reduce((b: LngLatBounds, p: any) => b.extend(p), new LngLatBounds(d.path[0], d.path[0])); const mid = place(along(T0 + num("t", 0.55) * (T1 - T0)));
const map = new Ml({ container: "map", style: st, center: [num("lon", mid[0]), num("lat", mid[1])], zoom: num("z", 14.3), pitch: q.get("flat") ? 0 : num("p", 58), bearing: num("b", -15), maxPitch: 70, attributionControl: { compact: false }, canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true } });
const spot = document.createElement("div"); spot.className = "here"; const tag = document.createElement("b"); spot.append(tag); const marker = new Marker({ element: spot }).setLngLat(mid).addTo(map);
const $ = <E extends HTMLElement>(s: string) => document.querySelector<E>(s)!; const slide = $<HTMLInputElement>("#t");
const show = () => { const t = Math.min(T1, T0 + Number(slide.value) * 60_000), p = place(along(t)), known = d.times.some((x: any) => Math.abs(x.t - t) < 30_000), w = since(p, t);
  marker.setLngLat(p); tag.textContent = (known ? "" : "about ") + clock(t); $("#say").textContent = clock(t); slide.setAttribute("aria-valuetext", clock(t));
  $("#how").textContent = known ? "This time and place are in the official report." : `Worked out: evenly between ${clock([...d.times].reverse().find((x: any) => x.t <= t).t)} and ${clock(d.times.find((x: any) => x.t >= t).t)}, the times in the official report. The tornado may have been faster or slower here.`;
  $("#warn").textContent = w == null ? "This place had no Tornado Warning when the tornado came." : t - w < 60_000 ? `The Tornado Warning for this place was issued at ${clock(w)}, the same minute.` : `This place had a Tornado Warning since ${clock(w)}, ${known ? "" : "about "}${minutes(t - w)} before the tornado came.`; };
slide.value = String(Math.round(num("t", 0.55) * Number(slide.max))); slide.oninput = show; show();
$("#whole").onclick = () => map.fitBounds(box, { padding: 60, pitch: 0, bearing: 0 }); $("#follow").onclick = () => map.easeTo({ center: marker.getLngLat(), zoom: 15 });
const shown = $("#shown").textContent!; const blocks = (on: boolean) => { $("#shown").textContent = on ? `Each block is about 220 yards wide and shows its strongest rating; press one for the rest. Not every building in it had that damage. ${n(d.ratings - d.alone)} ratings are shown this way. The other ${n(d.alone)} are in blocks with fewer than three and aren't shown, so that no home is singled out.` : shown; $("#blocks").setAttribute("aria-pressed", String(on)); for (const l of ["blocks", "block-names"]) map.setLayoutProperty(l, "visibility", on ? "visible" : "none"); for (const l of ["shapes", "shape-edges", "ef"]) map.setLayoutProperty(l, "visibility", on ? "none" : "visible"); };
$("#blocks").onclick = () => blocks($("#blocks").getAttribute("aria-pressed") !== "true");
const flat = (on: boolean) => { $("#flat").setAttribute("aria-pressed", String(on)); map.setLayoutProperty("tall", "visibility", on ? "none" : "visible"); map.easeTo({ pitch: on ? 0 : 58, duration: 0 }); }; $("#flat").onclick = () => flat($("#flat").getAttribute("aria-pressed") !== "true");
map.on("click", "blocks", (e) => { const p = e.features![0]!.properties as any, by = String(p.by).split(",").map(Number); new Popup().setLngLat(e.lngLat).setText(`${p.n} ratings in this block of about 220 by 220 yards: ${by.map((x, i) => (x ? `${x} of EF${i}` : "")).filter(Boolean).join(", ")}`).addTo(map); });
map.once("load", () => { if (q.get("blocks")) blocks(true); if (q.get("flat")) flat(true); if (q.get("whole")) map.fitBounds(box, { padding: 60, pitch: 0, bearing: 0, duration: 0 }); map.once("idle", () => (document.title = "ready")); });
(window as any).map = map; map.on("error", (e) => console.log("maperr", String(e.error).slice(0, 160)));
