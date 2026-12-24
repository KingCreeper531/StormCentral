import type { Feature } from "geojson";
import type { FilterSpecification, LayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import { haversineKm } from "@/lib/geo";
import type { BaseLayer } from "@/lib/map/style";
import { PLACE_KINDS, tidyName } from "@/lib/place-words";
import type { PlaceKind, StormPlace } from "@/lib/places/places";

export type SignKind = keyof typeof PLACE_KINDS;
export const isSignKind = (k: PlaceKind): k is SignKind => k in PLACE_KINDS;

/** Map sources: every sign, and the open one on its own. */
export const SIGNS_SRC = "signs";
export const SIGN_SELECTED_SRC = "sign-selected";
export const AIRPORT_SIGNS = "sign-airports";
export const PLACE_SIGNS = "sign-places";
/** Hospitals have a source of their own: two that would lie on each other become one sign with a 2. */
export const HOSPITALS_SRC = "hospitals";
export const HOSPITAL_SIGNS = "sign-hospitals";
export const HOSPITAL_GROUPS = "sign-hospital-groups";
/** Nothing to see: over the map's names it holds each hospital's spot, so no name is written across the sign. */
export const HOSPITAL_ROOM = "sign-hospital-room";
export const HOSPITAL_HIT_NEAR = "sign-hospital-hit-near";
export const HOSPITAL_HIT_WIDE = "sign-hospital-hit-wide";
export const SELECTED_SIGN = "sign-selected-icon";
/** Takes the taps on a sign inside a warning, over the warning's area, and only close to the sign: the rest of the area is the warning's. */
export const SIGN_HIT_NEAR = "sign-hit-near";
/** Takes the taps around a sign, under the warnings. */
export const SIGN_HIT_WIDE = "sign-hit-wide";
/** How far from a sign's middle those two reach, px. The wide one is a finger's; with only a mouse it's no wider than the other. */
export const HIT_NEAR = 13;
export const HIT_WIDE = 22;
export const wideReach = () => (window.matchMedia("(any-pointer: coarse)").matches ? HIT_WIDE : HIT_NEAR);

/** Signs show from here on: airports first, there are few of them. */
export const AIRPORT_ZOOM = 10.5;
export const HOSPITAL_ZOOM = 11;
export const PLACE_ZOOM = 12.4;
const NAME_ZOOM = 14.2;
/** From this zoom one of the chosen kinds is on the map. Farther out nothing is asked for. */
export const signsFrom = (kinds: readonly PlaceKind[]) => (kinds.includes("airport") ? AIRPORT_ZOOM : kinds.includes("hospital") ? HOSPITAL_ZOOM : PLACE_ZOOM);

/** Outline drawings (the H of the road sign for a hospital, and Lucide's plane, graduation cap, armchair and caravan, that one without its door: it would fill up at this size), with no plate behind them, so they can't be taken for a report or a storm. */
const DRAWING: Record<SignKind, readonly string[]> = {
  hospital: ["M6 2.5h12a3.5 3.5 0 0 1 3.5 3.5v12a3.5 3.5 0 0 1-3.5 3.5H6A3.5 3.5 0 0 1 2.5 18V6A3.5 3.5 0 0 1 6 2.5z", "M8.5 7.5v9", "M15.5 7.5v9", "M8.5 12h7"],
  airport: [
    "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  ],
  school: ["M22 10v6", "M6 12.5V16a6 3 0 0 0 12 0v-3.5", "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"],
  care: ["M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3", "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z", "M5 18v2", "M19 18v2"],
  mobileHomes: [
    "M18 19V9a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v8a2 2 0 0 0 2 2h2",
    "M7 10.5h6",
    "M22 17v1a1 1 0 0 1-1 1H10",
    "M6 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  ],
};
export const SIGN_KINDS = Object.keys(DRAWING) as SignKind[];

/** Over a dark map or the satellite map white with a dark edge, over a light one the other way round. */
export type SignLook = "night" | "day";
const LOOK = {
  night: { ink: "#ffffff", halo: "rgba(3,4,6,0.85)" },
  day: { ink: "#1d2530", halo: "rgba(255,255,255,0.92)" },
} as const;
export const signImageId = (kind: SignKind, look: SignLook) => `sign-${kind}-${look}`;
/** Drawn at twice its size, so it stays sharp. */
export const SIGN_PIXELS = 2;
const IMAGE = 24;
const DRAWN = 17;

export function signImage(kind: SignKind, look: SignLook): ImageData | null {
  const size = IMAGE * SIGN_PIXELS;
  const g = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d");
  if (!g) return null;
  g.scale(SIGN_PIXELS, SIGN_PIXELS);
  g.translate((IMAGE - DRAWN) / 2, (IMAGE - DRAWN) / 2);
  g.scale(DRAWN / 24, DRAWN / 24);
  g.lineCap = g.lineJoin = "round";
  const { ink, halo } = LOOK[look];
  for (const [color, width] of [[halo, 8], [ink, 2.7]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (const d of DRAWING[kind]) g.stroke(new Path2D(d));
  }
  return g.getImageData(0, 0, size, size);
}

export const signFeature = (p: StormPlace): Feature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [p.lon, p.lat] },
  properties: { id: p.id, kind: p.kind, name: p.name ? tidyName(p.name) : "" },
});

/** Which sign stays where there isn't room for all. Homes are few beside schools, and only there for who asked for them. */
const RANK: Record<SignKind, number> = { hospital: 0, airport: 0, mobileHomes: 1, care: 2, school: 3 };
/** The airport weather's dots stand at the same spot: the sign goes over the dot, clear of it. */
const RAISED = 24;

const byKind = (value: (k: SignKind) => string | number, other: string | number) => ["match", ["get", "kind"], ...SIGN_KINDS.flatMap((k) => [k, value(k)]), other];

function signLayout(font: string[], look: SignLook, raised: boolean): NonNullable<SymbolLayerSpecification["layout"]> {
  return {
    "icon-image": byKind((k) => signImageId(k, look), "") as never,
    "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.85, 15, 1],
    // Room around each: a big city has thousands of schools, and the map is for the storm.
    "icon-padding": ["interpolate", ["linear"], ["zoom"], 12.4, 16, 14, 8, 15.5, 1],
    ...(raised && { "icon-offset": ["match", ["get", "kind"], "airport", ["literal", [0, -RAISED]], ["literal", [0, 0]]] as never }),
    "text-font": font,
    "text-size": 11,
    "text-anchor": "top",
    "text-offset": [0, 0.85],
    "text-max-width": 9,
    // Where only one of the two fits, it's the sign.
    "text-optional": true,
    "symbol-sort-key": byKind((k) => RANK[k], 9) as never,
  };
}
const signPaint = (look: SignLook): NonNullable<SymbolLayerSpecification["paint"]> => ({ "text-color": LOOK[look].ink, "text-halo-color": LOOK[look].halo, "text-halo-width": 1.4 });

const ofKinds = (kinds: readonly SignKind[]): FilterSpecification => ["in", ["get", "kind"], ["literal", [...kinds]]];

/** The signs of the chosen kinds. They thin out where they'd pile up; whatever is drawn above them (names, storms) has its room first. */
export function signLayers(font: string[], look: SignLook, kinds: readonly SignKind[], raised: boolean, reach = HIT_WIDE): LayerSpecification[] {
  const layout = signLayout(font, look, raised);
  const paint = signPaint(look);
  const others = kinds.filter((k) => k !== "airport" && k !== "hospital");
  return [
    { id: SIGN_HIT_WIDE, type: "circle", source: SIGNS_SRC, minzoom: signsFrom(kinds), filter: ofKinds(kinds), paint: hitPaint(reach, raised) },
    { id: PLACE_SIGNS, type: "symbol", source: SIGNS_SRC, minzoom: PLACE_ZOOM, filter: ofKinds(others), layout: { ...layout, "text-field": ["step", ["zoom"], "", NAME_ZOOM, ["get", "name"]] }, paint },
    // Above the others, so an airport has its room first. Its name comes with it: it stands in for the base map's.
    { id: AIRPORT_SIGNS, type: "symbol", source: SIGNS_SRC, minzoom: AIRPORT_ZOOM, filter: ofKinds(kinds.filter((k) => k === "airport")), layout: { ...layout, "icon-padding": 1, "text-field": ["get", "name"], ...(raised && { "text-offset": [0, 1] }) }, paint },
  ];
}

/**
 * Hospitals' signs. Unlike the others they never give way: they lie on whatever is there, and `hospitalRoomLayer` keeps
 * the names away. They are drawn under the warnings and every mark of a storm all the same. Those that would
 * touch are one sign with their number. From zoom 17 on each has its own: there `apart` has made room enough.
 */
export const HOSPITAL_SOURCE = { cluster: true, clusterRadius: 30, clusterMaxZoom: 16 } as const;
/** Hospitals in one building have the same point in the lists, or nearly (they are exact to 11 m). They stand side by side, this far apart, m. */
export const APART_M = 20;
export function apart(hospitals: readonly StormPlace[]): StormPlace[] {
  const left = [...hospitals].sort((a, b) => (a.id < b.id ? -1 : 1));
  const placed: StormPlace[] = [];
  while (left.length) {
    const row = [left.shift()!];
    for (const p of row)
      for (let i = left.length - 1; i >= 0; i--) if (Math.abs(left[i]!.lat - p.lat) < 0.001 && haversineKm(left[i]!, p) * 1000 < APART_M) row.push(...left.splice(i, 1));
    if (row.length === 1) {
      placed.push(row[0]!);
      continue;
    }
    // West to east as they are, around their middle.
    row.sort((a, b) => a.lon - b.lon || (a.id < b.id ? -1 : 1));
    const middle = (of: (p: StormPlace) => number) => row.reduce((sum, p) => sum + of(p), 0) / row.length;
    const [lat, lon] = [middle((p) => p.lat), middle((p) => p.lon)];
    const step = (APART_M * 1.05) / (111_195 * Math.cos((lat * Math.PI) / 180));
    placed.push(...row.map((p, i) => ({ ...p, lat, lon: lon + (i - (row.length - 1) / 2) * step })));
  }
  return placed;
}
const HOSPITAL_SIZE = 1.1;
const HOSPITAL_NAME_ZOOM = 13;
export function hospitalLayers(font: string[], look: SignLook, reach = HIT_WIDE): LayerSpecification[] {
  return [
    { id: HOSPITAL_HIT_WIDE, type: "circle", source: HOSPITALS_SRC, minzoom: HOSPITAL_ZOOM, paint: { "circle-opacity": 0, "circle-radius": reach } },
    {
      id: HOSPITAL_SIGNS,
      type: "symbol",
      source: HOSPITALS_SRC,
      minzoom: HOSPITAL_ZOOM,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": signImageId("hospital", look),
        "icon-size": HOSPITAL_SIZE,
        "icon-allow-overlap": true,
        "text-font": font,
        "text-field": ["step", ["zoom"], "", HOSPITAL_NAME_ZOOM, ["get", "name"]],
        "text-size": 11,
        "text-anchor": "top",
        "text-offset": [0, 1.1],
        "text-padding": 0,
        "text-max-width": 9,
        // The name comes when there is room, the sign always.
        "text-optional": true,
      },
      paint: signPaint(look),
    },
    { id: HOSPITAL_GROUPS, type: "symbol", source: HOSPITALS_SRC, minzoom: HOSPITAL_ZOOM, filter: ["has", "point_count"], layout: groupLayout(font, look, HOSPITAL_SIZE), paint: { ...signPaint(look), "text-halo-width": 2.5 } },
  ];
}
/** The sign, and at its corner how many it stands for. */
const groupLayout = (font: string[], look: SignLook, size: number): NonNullable<SymbolLayerSpecification["layout"]> => ({
  "icon-image": signImageId("hospital", look),
  "icon-size": size,
  "icon-allow-overlap": true,
  "text-font": font,
  "text-field": ["case", ["has", "point_count"], ["to-string", ["get", "point_count"]], ""],
  "text-size": 15,
  "text-anchor": "left",
  "text-offset": [0.8, -0.5],
  "text-padding": 0,
  "text-allow-overlap": true,
});
/** A little smaller than the sign: a hospital's own name stands right under it. */
export const hospitalRoomLayer = (font: string[], look: SignLook): LayerSpecification => ({
  id: HOSPITAL_ROOM,
  type: "symbol",
  source: HOSPITALS_SRC,
  minzoom: HOSPITAL_ZOOM,
  layout: { ...groupLayout(font, look, HOSPITAL_SIZE * 0.8), "icon-padding": 0 },
  paint: { "icon-opacity": 0, "text-opacity": 0 },
});
export const hospitalHitLayer = (): LayerSpecification => ({ id: HOSPITAL_HIT_NEAR, type: "circle", source: HOSPITALS_SRC, minzoom: HOSPITAL_ZOOM, paint: { "circle-opacity": 0, "circle-radius": HIT_NEAR } });

/** Nothing to see, but it can be tapped. A kind that isn't on the map yet at this zoom has no room for taps either. */
const hitPaint = (radius: number, raised: boolean): NonNullable<Extract<LayerSpecification, { type: "circle" }>["paint"]> => ({
  "circle-opacity": 0,
  "circle-radius": ["step", ["zoom"], ["match", ["get", "kind"], "airport", radius, 0], PLACE_ZOOM, radius],
  ...(raised && { "circle-translate": [0, -RAISED / 2] as [number, number] }),
});
export const signHitLayer = (kinds: readonly SignKind[], raised: boolean): LayerSpecification => ({
  id: SIGN_HIT_NEAR,
  type: "circle",
  source: SIGNS_SRC,
  minzoom: signsFrom(kinds),
  filter: ofKinds(kinds),
  paint: hitPaint(HIT_NEAR, raised),
});

/** The open one: ringed, always there and with its name, at every zoom. */
export function selectedSignLayers(font: string[], look: SignLook, raised: boolean): LayerSpecification[] {
  const { ink, halo } = LOOK[look];
  const ring = (id: string, color: string, width: number): LayerSpecification => ({
    id,
    type: "circle",
    source: SIGN_SELECTED_SRC,
    paint: {
      "circle-radius": 15,
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": color,
      "circle-stroke-width": width,
      ...(raised && { "circle-translate": [0, -RAISED] as [number, number] }),
    },
  });
  return [
    ring("sign-selected-edge", halo, 4.5),
    ring("sign-selected-ring", ink, 2.5),
    {
      id: SELECTED_SIGN,
      type: "symbol",
      source: SIGN_SELECTED_SRC,
      layout: { ...signLayout(font, look, raised), "icon-size": 1, "icon-allow-overlap": true, "text-offset": [0, 1.6], "text-field": ["get", "name"] },
      paint: signPaint(look),
    },
  ];
}

/* ---------- One name for each airport ---------- */

/** The base map's names of airports: its own layer in MapTiler's styles, ours on CARTO's (lib/map/style placeNamesOfOurOwn). */
export const airportNameLayers = (layers: readonly BaseLayer[]): string[] => [...layers.filter((l) => l.type === "symbol" && l["source-layer"] === "aerodrome_label").map((l) => l.id), "own-airports"];

/** The two lists put the same airport up to this far apart, m. */
const SAME_AIRPORT_M = 3000;

/** Leaves out the names of airports that have a sign, which has the name too. The others (over the border, military) keep theirs. */
export const withoutSigned = (filter: FilterSpecification | null | undefined, at: readonly [number, number][]): FilterSpecification | null =>
  at.length ? (["all", ...(filter ? [filter] : []), [">", ["distance", { type: "MultiPoint", coordinates: at }], SAME_AIRPORT_M]] as unknown as FilterSpecification) : (filter ?? null);
