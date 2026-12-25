import { Map as Ml, addProtocol, setWorkerUrl } from "maplibre-gl"; setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
import { ownStyle, type OwnLook } from "../src/lib/own-map/style";
import { startOwnMap, ownTile } from "../src/components/map/own-map-protocol";
import { TERRAIN_SOURCE } from "../src/lib/map/style";
const q = new URLSearchParams(location.search); const city = q.get("city")!, photo = q.get("photo") === "1", look = (q.get("look") ?? "dark") as OwnLook;
const num = (k: string, d: number) => Number(q.get(k) ?? d);
startOwnMap(); addProtocol("tall", async ({ url }, stop) => { const r = await fetch(`/${city}/${url.slice(7)}.pbf`, { signal: stop.signal }); return { data: r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) }; });
const st = ownStyle({ look, lang: "en", origin: location.origin }) as any;
st.layers = st.layers.filter((l: any) => l.id !== "building" && l.id !== "building_3d");
st.sources.tall = { type: "vector", tiles: ["tall://{z}/{x}/{y}"], minzoom: 14, maxzoom: 14, attribution: "© Overture Maps Foundation" };
const H = ["coalesce", ["get", "h"], 4]; const cool = look === "dark" ? ["interpolate", ["linear"], H, 0, "#33415c", 30, "#43557a", 120, "#5f779f", 300, "#86a0c8"] : ["interpolate", ["linear"], H, 0, "#e3e6ec", 30, "#cfd6e2", 120, "#b1bfd4", 300, "#8fa4c4"];
const at = st.layers.findIndex((l: any) => l.type === "symbol");
const tall = { id: "tall", type: "fill-extrusion", source: "tall", "source-layer": "buildings", minzoom: 13, paint: { "fill-extrusion-height": H, "fill-extrusion-base": ["coalesce", ["get", "m"], 0], "fill-extrusion-color": photo ? ["coalesce", ["get", "c"], "#9a9a94"] : cool, "fill-extrusion-vertical-gradient": true } };
if (photo) { st.sources.photo = { type: "raster", tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 16, attribution: "USGS" }; const names = st.layers.slice(at).filter((l: any) => !/housenumber/.test(l.id)); st.layers = [{ id: "photo", type: "raster", source: "photo" }, tall, ...names]; }
else st.layers.splice(at, 0, tall);
if (q.get("terrain")) { st.sources.dem = { ...TERRAIN_SOURCE }; st.terrain = { source: "dem", exaggeration: 1 }; }
st.light = { anchor: "map", position: [1.3, 210, 40], intensity: photo ? 0.35 : 0.45, color: "#ffffff" };
st.sky = { "sky-color": look === "dark" ? "#0b1220" : "#a9c6e8", "horizon-color": look === "dark" ? "#1a2740" : "#e6eef7", "fog-color": look === "dark" ? "#0b1220" : "#e6eef7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.7 };
const map = new Ml({ container: "map", style: st, center: [num("lon", 0), num("lat", 0)], zoom: num("z", 15.2), pitch: num("p", 60), bearing: num("b", -20), maxPitch: 75, attributionControl: { compact: false }, canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true } });
(window as any).map = map; map.on("error", (e) => console.log("maperr", String(e.error).slice(0, 160))); map.once("idle", () => document.title = "ready"); void ownTile;
