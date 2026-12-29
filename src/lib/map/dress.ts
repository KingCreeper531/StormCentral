/**
 * The basemap's style as it should look in the end, put together before the map gets it: the person's look
 * (./style: basemapOps), our own names, the lines of the streets and the slots our layers go into, without the basemap's name for the town the
 * marker names. Done on the finished map, each of those is another round through the whole style, and a changed filter
 * makes MapLibre take every tile of the land apart a second time while the page opens.
 * Pure; components/map does the same to a map that's there when the settings change, and finds it done.
 */
import type { StyleSpecification } from "maplibre-gl";
import type { LatLon } from "../geo";
import { withoutTown } from "../map-place-label";
import { inkOf, streetLines, type StreetKind } from "./street-lines";
import { basemapOps, DEFAULT_MAP_STYLE, earlyStreetNames, layerGroup, namesAboveGround, placeNamesOfOurOwn, type BaseLayer, type MapStyle } from "./style";

/**
 * Z-order slots. Our layers insert *before* a slot marker, so stacking is
 * deterministic no matter which layer component mounts first. Data layers sit
 * beneath the basemap's labels (place names stay readable over radar);
 * interactive markers sit on top of everything.
 *
 * Where to plug in something new for the map's looks, from the ground up:
 *   what changes the ground (water of a flood, shadows, night)   before SLOTS.base; what must cover the radar: SLOTS.flood
 *   buildings in 3D (./buildings-3d), solid: right before SLOTS.base, so that rain, warnings and names lie over them
 *   the radar                                                    SLOTS.radar
 *   a storm in 3D                                                SLOTS.storm
 *   warnings, then names                                         SLOTS.warnings
 *   what falls in front of it all (rain, snow)                   SLOTS.tracks: over the names, under every sign one can tap
 * Each is a component of its own (components/map/layers) that is only mounted while its setting is on and takes its
 * layers and sources with it when it goes. Its code comes through later() (ui/later), so that who has it off loads nothing:
 * components/map/layers/buildings-3d-layer.tsx, mounted by basemap-style.tsx, is the example.
 * On 3D terrain, fills and lines are laid onto the ground, and whatever stands there and was drawn before them hides them.
 * What stands up has to go over the last of them there, whatever slot that is in, and be thin enough to show it (buildings3dBefore).
 * All of them share one budget of drawing time (./frame-budget); 3D terrain gives way first. The map tilts while `tilts` (./style) says so.
 */
export const SLOTS = {
  /** Plugin imagery that stands in for the basemap, under the GOES clouds. */
  base: "slot-base",
  satellite: "slot-satellite",
  outlook: "slot-outlook",
  heat: "slot-heat",
  radar: "slot-radar",
  /** Thin lines of streets and houses over the radar, then FEMA's flood zones, then the signs of hospitals, airports and schools. */
  streets: "slot-streets",
  flood: "slot-flood",
  /** What stands over the radar on the ground, and after it a storm in 3D: under every sign and warning. */
  buildings: "slot-buildings",
  storm: "slot-storm",
  signs: "slot-signs",
  tropical: "slot-tropical",
  /** Other countries' warnings: over the hurricanes' cones, under every one of the US's and Canada's. */
  abroad: "slot-abroad",
  warnings: "slot-warnings",
  /** Names that give way to every other word (counties, exits): over the warnings' color, but whatever stands higher gets its room first. */
  quiet: "slot-quiet",
  /** Our own words on the map, after its towns' names: "Rotating" beside a storm, a hurricane's name, a spotter's warning. */
  words: "slot-words",
  tracks: "slot-tracks",
  sites: "slot-sites",
  cells: "slot-cells",
  stormReports: "slot-storm-reports",
  reports: "slot-reports",
  /** Our own estimate's arrows, over every report. */
  marks: "slot-marks",
  /** Where a radar detected rotation: over everything else the map draws, so nothing but debris hides it. */
  tvs: "slot-tvs",
  /** Tornado debris (Pro): the more serious sign, over the detected rotation it comes with. */
  debris: "slot-debris",
} as const;
const BELOW_LABELS = [SLOTS.base, SLOTS.satellite, SLOTS.outlook, SLOTS.heat, SLOTS.radar, SLOTS.streets, SLOTS.flood, SLOTS.buildings, SLOTS.storm, SLOTS.signs, SLOTS.tropical, SLOTS.abroad, SLOTS.warnings, SLOTS.quiet, SLOTS.words];
const ABOVE_LABELS = [SLOTS.tracks, SLOTS.sites, SLOTS.cells, SLOTS.stormReports, SLOTS.reports, SLOTS.marks, SLOTS.tvs, SLOTS.debris];
/** The layers of our own map that name the states and islands (../own-map/style). */
const STATE_NAMES = ["place_state", "place_island"];
const marker = (id: string): BaseLayer => ({ id, type: "background", layout: { visibility: "none" }, paint: { "background-opacity": 0 } });

/** The place whose name the marker carries. */
export interface NamedPlace extends LatLon {
  name: string;
}

/** The filters that leave the basemap's own name for that place out. A place that drifts a little (GPS) keeps the same ones: changing them lays the names out again. */
export function townFilters(layers: readonly BaseLayer[], { name, lat, lon }: NamedPlace): { id: string; filter: readonly unknown[] }[] {
  const town = name.split(",")[0]!.trim();
  const at = { lat: Math.round(lat * 20) / 20, lon: Math.round(lon * 20) / 20 };
  return layers.flatMap((l) => {
    const filter = layerGroup(l) === "placeLabels" ? withoutTown(l.filter, town, at) : null;
    return filter ? [{ id: l.id, filter }] : [];
  });
}

export interface DressedStyle {
  style: StyleSpecification;
  /** The basemap's own layers as they came, which every later change is worked out from. */
  baseLayers: BaseLayer[];
  /** A text-font stack that exists on the basemap's glyph server. */
  font: string[];
  /** With `clear`: the ground, which the map leaves out, and how it is in the end. */
  background: { id: string; opacity: number } | null;
  /** It's for the dark basemap. */
  dark: boolean;
}

const set = (to: Record<string, unknown> | undefined, values: Record<string, unknown>) => {
  const out = { ...to, ...values };
  for (const k in out) if (out[k] === undefined) delete out[k];
  return out;
};

export function dressStyle(raw: StyleSpecification, look: { style: MapStyle; dark: boolean; town?: NamedPlace | null; /** Streets drawn as lines over the radar (./street-lines). */ streets?: readonly StreetKind[]; /** Something lies under the map until it has land of its own (./opening-picture). */ clear?: boolean }): DressedStyle {
  const baseLayers = raw.layers as unknown as BaseLayer[];
  const ops = new Map(basemapOps(baseLayers, look.style, { dark: look.dark, satellite: false, countiesOver: look.streets?.includes("county") }).map((op) => [op.id, op]));
  const towns = new Map(look.town ? townFilters(baseLayers, look.town).map((t) => [t.id, t.filter]) : []);
  const layers = baseLayers.map((l): BaseLayer => {
    const op = ops.get(l.id);
    const filter = towns.get(l.id) ?? op?.filter ?? l.filter;
    return { ...l, ...(filter !== undefined && { filter }), ...(op && { layout: set(l.layout, op.layout), paint: set(l.paint, op.paint) }) };
  });
  const ground = look.clear ? layers.find((l) => l.type === "background") : undefined;
  const opacity = ground?.paint?.["background-opacity"];
  if (ground) ground.paint = { ...ground.paint, "background-opacity": 0 };
  const lettered = baseLayers.find((l) => l.type === "symbol" && Array.isArray(l.layout?.["text-font"]));
  const font = (lettered?.layout?.["text-font"] as string[] | undefined) ?? ["Open Sans Regular"];
  const { poiLabels, labelSize, roadLabels, streetLines: named } = look.style;
  const own = placeNamesOfOurOwn(baseLayers, { ...DEFAULT_MAP_STYLE, poiLabels, labelSize }, { dark: look.dark, satellite: false }, font);
  const streetNames = earlyStreetNames(baseLayers, { ...DEFAULT_MAP_STYLE, roadLabels, streetLines: named, labelSize }, { dark: look.dark, satellite: false }).layers;
  const lines = streetLines(baseLayers, look.streets ?? [], inkOf(look.dark, look.style.basemap), look.style.counties) as unknown as BaseLayer[];
  // Over the rain and under everything that tells of a storm. MapLibre gives room to what lies higher first: over them,
  // the states pushed lightning and a hurricane's name off the map.
  const states = layers.filter((l) => STATE_NAMES.includes(l.id));
  const slots = BELOW_LABELS.flatMap((id) => [...(id === SLOTS.streets ? lines : id === SLOTS.signs ? states : []), marker(id)]);
  const rest = layers.filter((l) => !STATE_NAMES.includes(l.id));
  const { early, next } = namesAboveGround(rest);
  const under = next ? rest.findIndex((l) => l.id === next) : rest.length;
  const [below, above] = [rest.slice(0, under).filter((l) => !early.includes(l.id)), [...rest.filter((l) => early.includes(l.id)), ...rest.slice(under)]];
  return {
    style: { ...raw, layers: [...below, ...slots, ...([...(own?.layers ?? []), ...streetNames] as unknown as BaseLayer[]), ...above, ...ABOVE_LABELS.map(marker)] as unknown as StyleSpecification["layers"] },
    baseLayers,
    font,
    dark: look.dark,
    background: ground ? { id: ground.id, opacity: typeof opacity === "number" ? opacity : 1 } : null,
  };
}
