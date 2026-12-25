/**
 * Trial page: the 3D city in the light of a given minute. Like ../page3d.ts, and in the address also
 *   at=2026-12-21T18:00Z   the minute (now without it)      clouds=0..1   how much of the sky they cover
 *   radar=snow-day         a square cut-radar.ts wrote      off=shadows,windows,drops,light   leaves parts out (city: all buildings)
 *   temp=0.3               the air's temperature, °C, where NOAA can't tell rain from snow
 *   warning=1              as while a warning is on the map: ground as ever, no windows
 *   rules=0                also where the device's rules (allowed.ts) would turn it off
 *   still=0                shadows and windows also while the map moves
 */
import { addProtocol, Map as Ml, setWorkerUrl, type CustomLayerInterface } from "maplibre-gl";
import { ownTile, startOwnMap } from "../../src/components/map/own-map-protocol";
import { ownStyle, type OwnLook } from "../../src/lib/own-map/style";
import { watchDevice } from "./allowed";
import { drops } from "./drops";
import { cityLight } from "./layers";
import type { Prisms } from "./prisms";
import { fallingAt, sayFalling, type RadarCut } from "./radar-cut";
import { sunlight } from "./sunlight";

setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const [city, photo, look] = [q.get("city") ?? "chicago", q.get("photo") === "1", (q.get("look") ?? "light") as OwnLook];
const off = new Set((q.get("off") ?? "").split(","));
const [lat, lon] = [num("lat", 41.8827), num("lon", -87.6278)];
const start = q.get("at") ? Date.parse(q.get("at")!) : Date.now();
const opened = Date.now();
const now = () => start + Date.now() - opened;

const worker = new Worker("/prisms.worker.js", { type: "module" });
const asked = new Map<number, { yes: (p: Prisms) => void; no: () => void }>();
worker.onmessage = ({ data }: MessageEvent<{ id: number; made?: Prisms }>) => {
  const a = asked.get(data.id);
  asked.delete(data.id);
  if (data.made) a?.yes(data.made);
  else a?.no();
};
let asks = 0;
const city3d = cityLight(
  (tile, metersPerUnit) =>
    new Promise((yes, no) => {
      asked.set(++asks, { yes, no });
      worker.postMessage({ id: asks, tile, metersPerUnit }, [tile]);
    }),
);
city3d.onlyStill(q.get("still") !== "0");
startOwnMap();
void ownTile;
addProtocol("tall", async ({ url }, stop) => {
  const [z, x, y] = url.slice(7).split("/").map(Number) as [number, number, number];
  const r = await fetch(`/${city}/${z}/${x}/${y}.pbf`, { signal: stop.signal });
  const data = r.ok ? await r.arrayBuffer() : new ArrayBuffer(0);
  if (r.ok && !off.has("light")) city3d.tile(z, x, y, data.slice(0));
  return { data };
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const st = ownStyle({ look, lang: "en", origin: location.origin }) as any;
const H = ["coalesce", ["get", "h"], 4];
const cool = look === "dark" ? ["interpolate", ["linear"], H, 0, "#33415c", 30, "#43557a", 120, "#5f779f", 300, "#86a0c8"] : ["interpolate", ["linear"], H, 0, "#e3e6ec", 30, "#cfd6e2", 120, "#b1bfd4", 300, "#8fa4c4"];
st.layers = st.layers.filter((l: { id: string }) => l.id !== "building" && l.id !== "building_3d");
st.sources.tall = { type: "vector", tiles: ["tall://{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" };
const tall = { id: "tall", type: "fill-extrusion", source: "tall", "source-layer": "buildings", minzoom: 13, paint: { "fill-extrusion-height": H, "fill-extrusion-base": ["coalesce", ["get", "m"], 0], "fill-extrusion-color": photo ? ["coalesce", ["get", "c"], "#9a9a94"] : cool, "fill-extrusion-vertical-gradient": true } };
const names = st.layers.findIndex((l: { type: string }) => l.type === "symbol");
if (photo) {
  st.sources.photo = { type: "raster", tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 16, attribution: "USGS" };
  st.layers = [{ id: "photo", type: "raster", source: "photo" }, tall, ...st.layers.slice(names).filter((l: { id: string }) => l.id !== "housenumber")];
} else st.layers.splice(names, 0, tall);
// Today's flat map, to compare the time a picture takes.
if (off.has("city")) st.layers = st.layers.filter((l: { id: string }) => l.id !== "tall");
st.light = { anchor: "map", position: [1.3, 210, 40], intensity: photo ? 0.35 : 0.45, color: "#ffffff" };
const plain = look === "dark" ? ["#0b1220", "#1a2740", "#0b1220"] : ["#a9c6e8", "#e6eef7", "#e6eef7"];
st.sky = { "sky-color": plain[0], "horizon-color": plain[1], "fog-color": plain[2], "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.7 };

const cut: RadarCut | null = q.get("radar") ? await (await fetch(`/radar/${q.get("radar")}.json`)).json() : null;
if (cut && q.get("temp")) cut.celsius = num("temp", 0);
const map = new Ml({ container: "map", style: st, center: [lon, lat], zoom: num("z", 15.2), pitch: num("p", 60), bearing: num("b", -20), maxPitch: 75, attributionControl: { compact: false }, canvasContextAttributes: { antialias: true, preserveDrawingBuffer: q.get("keep") !== "0" } });
map.on("error", (e) => console.log("maperr", String(e.error).slice(0, 300)));
map.once("idle", () => (document.title = "ready"));

let falling: ReturnType<typeof drops> | null = null;
/** In how many floors there's light, only for looks: fewer after midnight by the sun. */
const lit = (hour: number) => (off.has("windows") ? 0 : hour > 23 || hour < 5 ? 0.07 : 0.18);
const set = (at: number) => {
  const here = fallingAt(cut, lat, lon, at);
  const s = sunlight(new Date(at), lat, lon, { dark: look === "dark", clouds: Math.max(num("clouds", 0), here ? 0.95 : 0), warning: q.get("warning") === "1" });
  if (off.has("shadows")) s.shadow = null;
  map.setLight(s.light, { duration: 0 } as never);
  map.setSky(s.sky);
  city3d.set(s, lit((((at / 3_600_000 + lon / 15) % 24) + 24) % 24));
  return { sun: s, here };
};

const box = document.createElement("div");
box.style.cssText = "position:absolute;left:10px;top:10px;display:flex;gap:8px;align-items:center;font:500 13px system-ui";
const STYLE = "padding:6px 10px;border-radius:8px;background:rgba(10,14,22,.82);color:#e8edf5;border:0;margin:0;font:inherit";
let shown = false;
const show = (on: boolean) => {
  if (on === shown) return;
  shown = on;
  if (!on) {
    for (const id of [city3d.windows.id, city3d.shadows.id]) map.removeLayer(id);
    falling?.remove();
    falling = null;
    box.remove();
    map.setLight(st.light);
    map.setSky(st.sky);
    return;
  }
  const { layers } = map.getStyle();
  map.addLayer(city3d.shadows as CustomLayerInterface, "tall");
  map.addLayer(city3d.windows as CustomLayerInterface, layers[layers.findIndex((l) => l.id === "tall") + 1]?.id);
  set(now());
  if (!cut) return;
  if (!off.has("drops")) {
    falling = drops(map, now, city3d.matrix);
    falling.set(cut, look !== "dark" && !photo && sunlight(new Date(now()), lat, lon, { dark: false }).night < 0.5);
  }
  const line = document.createElement("p");
  line.style.cssText = STYLE;
  line.textContent = sayFalling(cut, lat, lon, now());
  const button = document.createElement("button");
  button.style.cssText = `${STYLE};min-height:44px;cursor:pointer`;
  let paused = false;
  const name = () => (button.textContent = paused ? "Show rain and snow" : "Stop rain and snow");
  button.onclick = () => {
    falling?.pause((paused = !paused));
    name();
  };
  name();
  box.replaceChildren(line, ...(fallingAt(cut, lat, lon, now()) && falling ? [button] : []));
  document.body.append(box);
};
if (!off.has("light"))
  map.on("load", () => {
    if (q.get("rules") === "0") show(true);
    else watchDevice(map, show);
  });
Object.assign(window, { map, city3d, setMinute: set, dropStats: () => falling?.stats(), shown: () => shown });
