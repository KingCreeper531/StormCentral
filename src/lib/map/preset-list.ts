/** The built-in map styles, and making a share code of one: only the page of map styles needs these, and they come with it. */
import { cleanName, type MapPreset } from "./presets";
import { DEFAULT_MAP_STYLE, normalizeMapStyle, type MapStyle } from "./style";

const preset = (id: string, name: string, patch: Partial<MapStyle>): MapPreset => ({ id, name, style: normalizeMapStyle({ ...DEFAULT_MAP_STYLE, ...patch }) });

/** Built-in starting points; names are translated where they're shown. */
export const BUILTIN_PRESETS: readonly MapPreset[] = [
  preset("standard", "Standard", {}),
  preset("chaser", "Chaser", {
    basemap: "dark",
    hillshade: 0.3,
    counties: { show: "always", color: null, width: 1 },
    roads: "major",
    roadColor: "#facc15",
    poiLabels: false,
    labelSize: 1.1,
  }),
  preset("broadcast", "Broadcast", {
    basemap: "dark",
    states: { show: true, color: "#ffffff", width: 2 },
    counties: { show: "always", color: "#6b7280", width: 1 },
    roads: "off",
    roadLabels: false,
    poiLabels: false,
    landcover: false,
    buildings: false,
    streetLines: false,
    labelSize: 1.3,
  }),
  preset("terrain", "Terrain", { hillshade: 0.8, terrain3d: true, exaggeration: 2 }),
  preset("minimal", "Minimal", {
    counties: { show: "off", color: null, width: 1 },
    roads: "off",
    roadLabels: false,
    waterLabels: false,
    poiLabels: false,
    landcover: false,
    buildings: false,
    streetLines: false,
  }),
  preset("light", "Light", { basemap: "light", states: { show: true, color: "#374151", width: 1.25 } }),
];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The preset the style is exactly, if any (so its button can show as picked). */
export function matchingPreset(style: MapStyle, presets: readonly MapPreset[]): MapPreset | undefined {
  const s = normalizeMapStyle(style);
  return presets.find((p) => same(p.style, s));
}

/** Only what differs from the default. */
function diff(style: MapStyle): Partial<MapStyle> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(normalizeMapStyle(style))) if (!same(v, DEFAULT_MAP_STYLE[k as keyof MapStyle])) out[k] = v;
  // Codes from before there were streets over the radar don't say, and with the roads off that means none (decodeStyle).
  if (style.roads === "off") out.streetLines = style.streetLines;
  return out as Partial<MapStyle>;
}

const toBase64Url = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** A share code for a style and its name. */
export function encodeStyle(name: string, style: MapStyle): string {
  return toBase64Url(JSON.stringify({ v: 1, n: cleanName(name), s: diff(style) }));
}
