/** Trial: a river gauge as a post among the 3D buildings. ?gauge=harp1&lang=es&unit=m&look=light&three=1 */
import { addProtocol, Map as Ml, setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import { ownStyle, type OwnLook } from "../src/lib/own-map/style";
import { startOwnMap } from "../src/components/map/own-map-protocol";
import { gaugePost, postHeight, type GaugePost, type RawFlow, type RawGauge } from "./gauge/post";
import { height, LEVEL_WORDS, say, t, type How, type Lang } from "./gauge/say";

const q = new URLSearchParams(location.search);
const lid = (q.get("gauge") ?? "harp1").toLowerCase().replace(/[^a-z0-9]/g, "");
const lang: Lang = q.get("lang") === "es" ? "es" : "en";
const look: OwnLook = q.get("look") === "light" ? "light" : "dark";
const word = (key: string, vars?: Record<string, string>) => t(lang, key, vars);
const $ = (id: string) => document.getElementById(id)!;
document.documentElement.lang = lang;
document.documentElement.dataset.look = look;

/** The weather service's own colors for flood stages; every plate is also wider than the one below it. */
const COLOR = { action: "#ffe04d", minor: "#ff9900", moderate: "#e0301e", major: "#c23bd6" } as const;
const WIDE = { action: 3.2, minor: 4, moderate: 4.8, major: 5.6 } as const;
const FT = 0.3048;

/** A square of so many metres around the gauge. */
function square(p: GaugePost, metres: number): GeoJSON.Polygon {
  const a = metres / 2 / 111_195;
  const b = a / Math.cos((p.lat * Math.PI) / 180);
  const at = (x: number, y: number) => [p.lon + x * b, p.lat + y * a];
  return { type: "Polygon", coordinates: [[at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)]] };
}

/** The post in pieces from one height to another, in feet. Heights are true; how wide it is says nothing. */
function pieces(p: GaugePost): GeoJSON.FeatureCollection {
  const out: GeoJSON.Feature[] = [];
  const add = (from: number, to: number, wide: number, color: string) => to > from && out.push({ type: "Feature", properties: { from: from * FT, to: to * FT, color }, geometry: square(p, wide) });
  const top = postHeight(p);
  const level = Math.max(0, p.now?.feet ?? 0);
  for (let f = 0; f < top; f++) {
    add(f, Math.min(f + 1, level), 2.1, f % 2 ? "#4ea3ff" : "#2f7fd6");
    add(Math.max(f, level), f + 1, 2, f % 2 ? "#f7f9fc" : "#7d879a");
  }
  for (const s of p.stages) add(s.feet - 0.2, s.feet + 0.2, WIDE[s.level], COLOR[s.level]);
  // The forecast's highest: a plate wider than all others, white over black.
  if (p.crest) {
    add(p.crest.feet - 0.25, p.crest.feet, 6.6, "#10151f");
    add(p.crest.feet, p.crest.feet + 0.25, 6.6, "#ffffff");
  }
  return { type: "FeatureCollection", features: out };
}

function text(p: GaugePost, h: How) {
  const s = say(p, h);
  const box = $("text");
  const put = (tag: string, words: string, how: { cls?: string; lang?: string } = {}, into: HTMLElement = box) => {
    const e = document.createElement(tag);
    e.textContent = words;
    if (how.cls) e.className = how.cls;
    if (how.lang) e.lang = how.lang;
    into.append(e);
    return e;
  };
  box.replaceChildren();
  put("h1", `${word("River gauge")}: ${p.name}`);
  put("p", s.level.join(" "));
  put("p", s.forecast.join(" "));
  for (const c of s.care) put("p", c, { cls: "care" });
  if (s.words) {
    put("h2", s.words.intro);
    put("blockquote", s.words.text, { lang: "en" });
    put("p", [s.words.note, s.words.why].filter(Boolean).join(" "), { cls: "small" });
  } else if (s.noWords) put("p", s.noWords, { cls: "small" });
  const marks = [...p.stages.map((x) => ({ name: word(LEVEL_WORDS[x.level]), feet: x.feet, color: COLOR[x.level] as string, wide: WIDE[x.level] as number })), ...(p.crest ? [{ name: word("Highest in the forecast"), feet: p.crest.feet, color: "#fff", wide: 6.6 }] : []), ...(p.now ? [{ name: word("Now"), feet: p.now.feet, color: "#4ea3ff", wide: 2.1 }] : [])];
  if (marks.length) {
    put("h2", word("Flood stages"));
    const list = put("ul", "", { cls: "marks" });
    for (const m of marks.sort((a, b) => b.feet - a.feet)) {
      const li = put("li", "", {}, list);
      const i = put("i", "", {}, li);
      i.style.cssText = `width:${m.wide * 0.4}rem;background:${m.color}`;
      put("span", m.name, {}, li);
      put("b", height(m.feet, h), {}, li);
    }
  }
  const legend = put("p", word("The striped post stands at the gauge, as high as the marks on it. Each band is one foot. Blue is the level now."), { cls: "small" });
  legend.id = "legend";
  legend.hidden = true;
  const north = put("button", word("North up, from above")) as HTMLButtonElement;
  north.type = "button";
  north.id = "north";
  const src = put("p", "", { cls: "small" });
  src.style.marginTop = "1rem";
  const a = put("a", word("Source: NOAA, National Water Prediction Service"), {}, src) as HTMLAnchorElement;
  a.href = `https://water.noaa.gov/gauges/${lid}`;
  $("short").textContent = s.short;
}

function show(p: GaugePost) {
  startOwnMap();
  setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
  addProtocol("tall", async ({ url }, stop) => {
    const r = await fetch(`/buildings/${lid}/${url.slice(7)}.pbf`, { signal: stop.signal });
    return { data: r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) };
  });
  const style = ownStyle({ look, lang, origin: location.origin }) as StyleSpecification;
  style.layers = style.layers.filter((l) => l.id !== "building_3d");
  const map = new Ml({ container: "map", style, center: [p.lon, p.lat], zoom: 14.5, maxPitch: 75, attributionControl: { compact: true }, canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true } });
  (window as unknown as { map: Ml }).map = map;
  map.on("error", (e) => console.log("maperr", String(e.error).slice(0, 160)));
  // On a narrow map the credits wait behind their "i", as everywhere: the line about the gauge needs the room.
  const narrow = () => map.getContainer().clientWidth < 640 && map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  map.once("idle", narrow);
  const button = $("view") as HTMLButtonElement;
  button.textContent = word("3D view");
  button.hidden = p.farZero;
  let on = false;
  let built = false;

  const build = () => {
    built = true;
    map.addSource("post", { type: "geojson", data: pieces(p) });
    map.addSource("tall", { type: "vector", tiles: ["tall://{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" });
    const above = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    const H = ["coalesce", ["get", "h"], 4] as never;
    const colors = look === "dark" ? ["#33415c", "#43557a", "#5f779f"] : ["#e3e6ec", "#cfd6e2", "#b1bfd4"];
    map.addLayer({ id: "tall", type: "fill-extrusion", source: "tall", "source-layer": "buildings", minzoom: 13, paint: { "fill-extrusion-height": H, "fill-extrusion-base": ["coalesce", ["get", "m"], 0], "fill-extrusion-color": ["interpolate", ["linear"], H, 0, colors[0]!, 30, colors[1]!, 120, colors[2]!] as never } }, above);
    map.addLayer({ id: "post", type: "fill-extrusion", source: "post", paint: { "fill-extrusion-height": ["get", "to"], "fill-extrusion-base": ["get", "from"], "fill-extrusion-color": ["get", "color"], "fill-extrusion-vertical-gradient": false } });
  };
  // So near that the post is about a third of the map high.
  const near = () => Math.min(20, Math.max(17.5, Math.log2((78_271.5 * Math.cos((p.lat * Math.PI) / 180) * map.getContainer().clientHeight * 0.33) / (postHeight(p) * FT))));
  // Nothing flies: the camera is at its place at once, for everybody.
  const turn = (to: boolean, told = true) => {
    on = to;
    if (on && !built) build();
    for (const l of ["tall", "post"]) if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", on ? "visible" : "none");
    if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", on ? "none" : "visible");
    map.setPaintProperty("spot", "circle-opacity", on ? 0 : 1);
    map.setPaintProperty("spot", "circle-stroke-opacity", on ? 0 : 1);
    map.jumpTo(on ? { center: [p.lon, p.lat], zoom: Number(q.get("z") ?? near()), pitch: Number(q.get("p") ?? 74), bearing: Number(q.get("b") ?? 60) } : { center: [p.lon, p.lat], zoom: 14.5, pitch: 0, bearing: 0 });
    button.setAttribute("aria-pressed", String(on));
    $("legend").hidden = !on;
    if (told) $("told").textContent = word(on ? "3D is on" : "The flat map is on");
  };
  map.once("load", () => {
    map.addSource("spot", { type: "geojson", data: { type: "Point", coordinates: [p.lon, p.lat] } });
    map.addLayer({ id: "spot", type: "circle", source: "spot", paint: { "circle-radius": 9, "circle-color": "#ffffff", "circle-stroke-color": "#10151f", "circle-stroke-width": 3 } });
    button.onclick = () => turn(!on);
    $("north").onclick = () => map.jumpTo({ pitch: 0, bearing: 0 });
    turn(q.get("three") === "1" && !p.farZero, false);
    map.once("idle", () => (document.title = "ready"));
  });
  map.getCanvas().addEventListener("webglcontextlost", () => flat());
}

/** Without a 3D picture the words stay: they say all of it. */
function flat() {
  document.querySelector("main")!.className = "words";
  document.querySelector<HTMLElement>(".map")!.hidden = $("legend").hidden = $("north").hidden = true;
  const note = document.createElement("p");
  note.className = "small";
  note.textContent = word("The 3D picture can't be shown here. Everything it shows is in the text.");
  $("text").prepend(note);
  document.title = "ready";
}

async function start() {
  const get = async <T>(f: string) => (await fetch(`/gauge/${f}.json`)).json() as Promise<T>;
  const [raw, flow, made] = await Promise.all([get<RawGauge>(lid), get<RawFlow>(`${lid}-flow`), get<{ time: number }>(`${lid}-when`)]);
  // The trial shows a saved answer, so "now" is when it was saved.
  const p = gaugePost(raw, flow, made.time);
  if (!p) throw new Error("no gauge");
  text(p, { lang, unit: q.get("unit") === "m" ? "m" : "ft", now: made.time });
  try {
    show(p);
  } catch (e) {
    console.log("no 3D", String(e).slice(0, 120));
    flat();
  }
}
start().catch(() => {
  $("text").textContent = word("This gauge couldn't be loaded.");
  $("view").hidden = $("short").hidden = true;
  document.title = "ready";
});
