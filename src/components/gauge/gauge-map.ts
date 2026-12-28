import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, getVersion, Map as MlMap, MercatorCoordinate, setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import { isKnown, KNOWN_HEIGHT } from "@/lib/gauge-post/houses";
import { postHeight, type GaugePost } from "@/lib/gauge-post/post";
import { labels, type How } from "@/lib/gauge-post/say";
import { mapWorkerUrl } from "@/lib/map/style";
import { HOUSES_SOURCE, ownStyle, type OwnLook } from "@/lib/own-map/style";
import { useMapStyleStore } from "@/store/map-style-store";
import * as ownMap from "../map/own-map-protocol";
import { startOwn } from "../map/own-map-start";

/** The weather service's own colors for flood stages; every plate is also wider than the one below it. */
export const COLOR = { action: "#ffe04d", minor: "#ff9900", moderate: "#e0301e", major: "#c23bd6" } as const;
export const WIDE = { action: 3.2, minor: 4, moderate: 4.8, major: 5.6 } as const;
const FT = 0.3048;
const FLAT_ZOOM = 14.5;
/** Meadow, woods and towns in the dark look, beside its lighter ground here. */
const DARK_GROUND = { landcover: "#1c2b2e", landuse_town: "#1e2637" } as const;

/** A square of so many metres around the gauge. */
function square(p: GaugePost, metres: number): GeoJSON.Polygon {
  const a = metres / 2 / 111_195;
  const b = a / Math.cos((p.lat * Math.PI) / 180);
  const at = (x: number, y: number) => [p.lon + x * b, p.lat + y * a];
  return { type: "Polygon", coordinates: [[at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)]] };
}

/** The post in pieces from one height to another, in feet. Heights are true; how wide it is says nothing. */
export function pieces(p: GaugePost): GeoJSON.FeatureCollection {
  const out: GeoJSON.Feature[] = [];
  const add = (from: number, to: number, wide: number, color: string) => to > from && out.push({ type: "Feature", properties: { from: from * FT, to: to * FT, color }, geometry: square(p, wide) });
  const top = postHeight(p);
  const level = Math.max(0, p.now?.feet ?? 0);
  for (let f = 0; f < top; f++) {
    add(f, Math.min(f + 1, level), 2.1, f % 2 ? "#4ea3ff" : "#2f7fd6");
    add(Math.max(f, level), f + 1, 2, f % 2 ? "#f7f9fc" : "#7d879a");
  }
  for (const s of p.stages) add(s.feet - 0.2, s.feet + 0.2, WIDE[s.level], COLOR[s.level]);
  // The forecast's highest: a ring around all plates, white over black, so that it hides none of them.
  if (p.crest) {
    const ring: GeoJSON.Polygon = { type: "Polygon", coordinates: [...square(p, 7.4).coordinates, ...square(p, 6).coordinates.map((r) => [...r].reverse())] };
    for (const [from, to, color] of [[p.crest.feet - 0.25, p.crest.feet, "#10151f"], [p.crest.feet, p.crest.feet + 0.25, "#ffffff"]] as const) out.push({ type: "Feature", properties: { from: from * FT, to: to * FT, color }, geometry: ring });
  }
  return { type: "FeatureCollection", features: out };
}

export interface Around {
  map: HTMLElement;
  /** The buttons over the map, and the line below: what the post has to stay clear of. */
  tops: HTMLElement;
  short: HTMLElement;
  stage: HTMLElement;
  crest: HTMLElement;
}
export interface GaugeMap {
  turn: (on: boolean) => void;
  north: () => void;
  update: (p: GaugePost, h: How) => void;
  remove: () => void;
}

/**
 * The map with one gauge: flat with a dot, or tilted with the post among the houses. Throws where there's no 3D
 * graphics. `lost`: they went away. `heights`: a house on the screen says how high it is. Until one does they all stay
 * flat, since one height for every house would be a made-up town.
 */
export function gaugeMap(els: Around, first: GaugePost, how: How, { look, title, lost, heights }: { look: OwnLook; title: string; lost: () => void; heights: () => void }): GaugeMap {
  let p = first;
  let h = how;
  startOwn(ownMap, () => useMapStyleStore.getState().style.buildings3d);
  setWorkerUrl(mapWorkerUrl(getVersion()));
  const style = ownStyle({ look, lang: h.t.lang, origin: location.origin }) as StyleSpecification;
  // Seen from near, the dark look is black on black: here the ground is lighter, the water lighter still, with a line at its edge.
  if (look === "dark") {
    for (const l of style.layers) {
      if (l.type === "background") l.paint = { ...l.paint, "background-color": "#1a2130" };
      if (l.type === "fill" && l.id in DARK_GROUND) l.paint = { ...l.paint, "fill-color": DARK_GROUND[l.id as keyof typeof DARK_GROUND] };
    }
    const at = style.layers.findIndex((l) => l.type === "fill" && "source-layer" in l && l["source-layer"] === "water");
    const water = style.layers[at];
    if (water?.type === "fill") {
      water.paint = { ...water.paint, "fill-color": "#24507a", "fill-opacity": 1 };
      style.layers.splice(at + 1, 0, { id: "water-edge", type: "line", source: water.source, "source-layer": "water", ...(water.filter ? { filter: water.filter } : {}), paint: { "line-color": "#7fb2e0", "line-width": 1.5 } });
    }
  }
  const map = new MlMap({ container: els.map, style, center: [p.lon, p.lat], zoom: FLAT_ZOOM, maxPitch: 75, locale: { "Map.Title": title, "AttributionControl.ToggleAttribution": h.t("Map credits") }, attributionControl: false, canvasContextAttributes: { antialias: true } });
  map.addControl(new AttributionControl({ compact: true }), "bottom-right");
  map.getCanvas().addEventListener("webglcontextlost", lost);
  const small = () => map.getContainer().clientWidth < 640;
  // On a narrow map the credits wait behind their "i", as everywhere: the line about the gauge needs the room.
  map.once("idle", () => small() && map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));

  let on = false;
  let loaded = false;
  let built = false;
  let tall = false;
  let tags = labels(p, h);

  const room = () => ({ top: els.tops.offsetHeight + 12, bottom: els.short.offsetHeight + 38 });
  // The two labels hang at their heights: worked out with each picture the map draws, from the map's own matrix.
  const hang = (m: ArrayLike<number>) => {
    const { clientWidth: W, clientHeight: H } = map.getContainer();
    const free = room();
    // Beside the ring's edge, which is 7.4 m wide, seen from its corner.
    const away = (7.4 / 2) * 1.42 * (2 ** map.getZoom() / (78_271.5 * Math.cos((p.lat * Math.PI) / 180))) + 6;
    const put = [
      { e: els.stage, tag: tags.stage, side: 1 },
      // On a phone the post stands to the left, and both labels to its right.
      { e: els.crest, tag: tags.crest, side: small() ? 1 : -1 },
    ].flatMap(({ e, tag, side }) => {
      e.hidden = !on || !tag;
      if (e.hidden) return [];
      e.textContent = tag!.text;
      const c = MercatorCoordinate.fromLngLat([p.lon, p.lat], tag!.feet * FT);
      const at = (r: number) => m[r]! * c.x + m[4 + r]! * c.y + m[8 + r]! * c.z + m[12 + r]!;
      const x = ((at(0) / at(3) + 1) / 2) * W;
      const y = ((1 - at(1) / at(3)) / 2) * H;
      const wide = side > 0 ? W - 6 - (x + away) : x - away - 6;
      e.style.maxWidth = `${Math.max(0, Math.floor(wide))}px`;
      const seen = at(3) > 0 && wide > 60 && e.scrollWidth <= e.clientWidth + 1;
      return [{ e, side, seen, left: side > 0 ? x + away : x - away - e.offsetWidth, top: y - e.offsetHeight / 2, high: e.offsetHeight }];
    });
    // Two on the same side that touch move apart, each by half.
    const [s, c] = put;
    if (s && c && s.side === c.side && s.seen && c.seen) {
      const [up, low] = tags.stage!.feet >= tags.crest!.feet ? [s, c] : [c, s];
      const over = up.top + up.high + 3 - low.top;
      if (over > 0) {
        up.top = Math.max(free.top, up.top - over / 2);
        low.top = up.top + up.high + 3;
      }
    }
    // Where one would still lie over a button, the line below or the map's edge it goes: the list has the same words.
    for (const { e, seen, left, top, high } of put) {
      e.hidden = !seen || left < 4 || top < free.top - 4 || top + high > H - free.bottom + 4;
      e.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    }
  };

  /** The houses stand up once somebody knows how high one on screen is. */
  const raise = () => {
    if (tall || !on || !map.querySourceFeatures(HOUSES_SOURCE, { sourceLayer: "buildings" }).some((f) => isKnown(f.properties))) return;
    tall = true;
    map.setLayoutProperty("tall", "visibility", "visible");
    map.setLayoutProperty("building", "visibility", "none");
    heights();
  };
  const build = () => {
    built = true;
    map.addSource("post", { type: "geojson", data: pieces(p) });
    const above = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    const H = KNOWN_HEIGHT as never;
    const colors = look === "dark" ? ["#33415c", "#43557a", "#5f779f"] : ["#e3e6ec", "#cfd6e2", "#b1bfd4"];
    map.addLayer({ id: "tall", type: "fill-extrusion", source: HOUSES_SOURCE, "source-layer": "buildings", minzoom: 14, filter: ["!=", ["get", "p"], 1], layout: { visibility: "none" }, paint: { "fill-extrusion-height": H, "fill-extrusion-base": ["coalesce", ["get", "m"], 0], "fill-extrusion-color": ["interpolate", ["linear"], H, 0, colors[0]!, 30, colors[1]!, 120, colors[2]!] as never } }, above);
    map.addLayer({ id: "post", type: "fill-extrusion", source: "post", paint: { "fill-extrusion-height": ["get", "to"], "fill-extrusion-base": ["get", "from"], "fill-extrusion-color": ["get", "color"], "fill-extrusion-vertical-gradient": false } });
    map.addLayer({ id: "labels", type: "custom", render: (_gl, args) => hang(args.defaultProjectionData.mainMatrix as ArrayLike<number>) });
    map.on("idle", raise);
  };
  // So near that the post fills about half of what is free between the buttons and the line.
  const near = () => Math.min(20, Math.max(17.5, Math.log2((78_271.5 * Math.cos((p.lat * Math.PI) / 180) * Math.max(80, map.getContainer().clientHeight - room().top - room().bottom) * 0.46) / (postHeight(p) * FT))));
  // Nothing flies: the camera is at its place at once, for everybody.
  const look3d = () => {
    if (on && !built) build();
    if (built) {
      map.setLayoutProperty("post", "visibility", on ? "visible" : "none");
      map.setLayoutProperty("tall", "visibility", on && tall ? "visible" : "none");
      map.setLayoutProperty("building", "visibility", on && tall ? "none" : "visible");
    }
    map.setPaintProperty("spot", "circle-opacity", on ? 0 : 1);
    map.setPaintProperty("spot", "circle-stroke-opacity", on ? 0 : 1);
    map.jumpTo(on ? { padding: { top: room().top + 14, bottom: room().bottom, left: 0, right: small() ? map.getContainer().clientWidth * 0.36 : 0 }, center: [p.lon, p.lat], zoom: near(), pitch: 74, bearing: 60 } : { padding: { top: 0, bottom: 0, left: 0, right: 0 }, center: [p.lon, p.lat], zoom: FLAT_ZOOM, pitch: 0, bearing: 0 });
    if (!on) els.stage.hidden = els.crest.hidden = true;
  };
  map.once("load", () => {
    loaded = true;
    map.addSource("spot", { type: "geojson", data: { type: "Point", coordinates: [p.lon, p.lat] } });
    map.addLayer({ id: "spot", type: "circle", source: "spot", paint: { "circle-radius": 9, "circle-color": "#ffffff", "circle-stroke-color": "#10151f", "circle-stroke-width": 3 } });
    look3d();
  });
  return {
    turn: (to) => {
      on = to;
      if (loaded) look3d();
    },
    north: () => void map.jumpTo({ pitch: 0, bearing: 0 }),
    update: (post, words) => {
      p = post;
      h = words;
      tags = labels(p, h);
      if (built) (map.getSource("post") as { setData?: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData?.(pieces(p));
      map.triggerRepaint();
    },
    remove: () => map.remove(),
  };
}
