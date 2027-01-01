/**
 * Add-ons are plain JSON files (`stormcentral.json`) hosted on GitHub. They
 * are data, never code: a theme is a set of colours and looks (./look), a plugin is a list of map
 * layers (tile services or GeoJSON). Everything is validated here before it
 * reaches the store, the DOM or the map.
 */

import { fill, type Vars } from "@/lib/i18n/core";
import type { Theme } from "@/lib/theme";
import { colorReader, isHexColor, looksOf, lookVars, type Looks, type Note, type ReadColor } from "./look";
import { CSS_MAX } from "./look-key";

export { isHexColor };

/** Theme colour slots, each mapped to the `--color-<slot>` token. */
export const THEME_SLOTS = [
  "canvas",
  "surface-1",
  "surface-2",
  "surface-3",
  "line",
  "line-strong",
  "ink",
  "ink-2",
  "ink-3",
  "accent",
  "go",
  "caution",
  "nogo",
  "series-1",
  "series-2",
  "series-3",
  "grid",
] as const;
export type ThemeSlot = (typeof THEME_SLOTS)[number];

export interface AddonMeta {
  /** Stable key: the manifest URL it was installed from. */
  id: string;
  name: string;
  author: string | null;
  description: string | null;
  /** Where it came from (the GitHub page to link to). */
  homepage: string | null;
  version: string | null;
}

/** Corners in pixels: of cards, and of buttons and fields. */
export interface Corners {
  panel?: number;
  control?: number;
}
/** What a theme is at night, whole: what its "night" leaves out is as by day. */
export interface NightLooks extends Looks {
  colors: Partial<Record<ThemeSlot, string>>;
}

export interface ThemeAddon extends AddonMeta, Looks {
  type: "theme";
  /** Light or dark base: picks the basemap and fills in any colour left out. */
  base: Theme;
  colors: Partial<Record<ThemeSlot, string>>;
  /** "vivid": full, bright animated skies that follow the weather and time of day (built-in effect, no code). */
  sky?: "vivid";
  /** Light by day, dark at night at the selected location ("base": "auto" in the manifest). */
  followSun?: boolean;
  /** CSS of its own, as its author wrote it: only what lib/addons/own-css lets through reaches the page. */
  css?: string;
  /** With `followSun`: how it looks at night. */
  night?: NightLooks;
  /**
   * "dot": big readouts and headers in a dot-matrix font, small labels in the mono (built-in font, no download from elsewhere).
   * "humanist": the friendly sans the device has (Segoe UI, Myriad, Noto Sans).
   */
  font?: "dot" | "humanist";
  /** "dot": flat dot-grid weather icons in the text colour instead of the colour artwork (built in). */
  icons?: "dot";
  /** "pill": fully rounded buttons, fields and switches, and 16 px cards. Or sizes of its own. */
  corners?: "pill" | Corners;
}

export interface RasterLayer {
  kind: "raster";
  id: string;
  name: string;
  /** `{z}/{x}/{y}`, `{quadkey}` or `{bbox-epsg-3857}` tile templates (https only). */
  tiles: string[];
  tileSize: 256 | 512;
  minzoom: number;
  maxzoom: number;
  opacity: number;
  attribution: string | null;
  /** Shown when the plugin is installed; people can turn each layer on or off. */
  visible: boolean;
  /** "below-radar" for imagery of the ground (it would hide the radar); overlays go above it. */
  position: "above-radar" | "below-radar";
}

export interface GeoJsonLayer {
  kind: "geojson";
  id: string;
  name: string;
  url: string;
  color: string;
  opacity: number;
  attribution: string | null;
  visible: boolean;
}

export type PluginLayer = RasterLayer | GeoJsonLayer;

export interface PluginAddon extends AddonMeta {
  type: "plugin";
  layers: PluginLayer[];
}

export type Addon = ThemeAddon | PluginAddon;

/** Why an add-on can't be used, in words people read: `text` is what gets translated, `vars` fill it in. */
export class AddonError extends Error {
  constructor(
    readonly text: string,
    readonly vars?: Vars,
  ) {
    super(fill(text, vars));
  }
}

const MAX_LAYERS = 8;

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  // Control characters out, whitespace collapsed. Rendered as React text, never HTML.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

function httpsUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 2048) return null;
  try {
    const u = new URL(v.replace(/\{/g, "%7B").replace(/\}/g, "%7D"));
    return u.protocol === "https:" && u.hostname.includes(".") ? v : null;
  } catch {
    return null;
  }
}

/** A tile template needs {z}, {x} and {y} (any order, for WMTS), {quadkey} or {bbox-epsg-3857}. */
const hasTileTokens = (t: string) => (t.includes("{z}") && t.includes("{x}") && t.includes("{y}")) || t.includes("{quadkey}") || t.includes("{bbox-epsg-3857}");
const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
const slug = (v: unknown, i: number) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/i.test(v) ? v : `layer-${i}`);

function parseLayer(raw: unknown, i: number): PluginLayer {
  if (!raw || typeof raw !== "object") throw new AddonError("Layer {n} isn't an object.", { n: i + 1 });
  const l = raw as Record<string, unknown>;
  const name = text(l.name, 60) ?? `Layer ${i + 1}`;
  const attribution = text(l.attribution, 200);
  const opacity = num(l.opacity, 0.1, 1, 0.75);
  const visible = l.visible !== false;
  if (l.type === "raster") {
    const list = Array.isArray(l.tiles) ? l.tiles : [l.tiles];
    const tiles = list.map(httpsUrl).filter((t): t is string => !!t && hasTileTokens(t)).slice(0, 4);
    if (!tiles.length) throw new AddonError('"{name}" needs an https tile URL with {tiles}.', { name, tiles: "{z}/{x}/{y}, {quadkey}, {bbox-epsg-3857}" });
    const minzoom = num(l.minzoom, 0, 22, 0);
    return {
      kind: "raster",
      id: slug(l.id, i),
      name,
      tiles,
      tileSize: l.tileSize === 512 ? 512 : 256,
      minzoom,
      maxzoom: num(l.maxzoom, minzoom, 22, 18),
      opacity,
      attribution,
      visible,
      position: l.position === "below-radar" ? "below-radar" : "above-radar",
    };
  }
  if (l.type === "geojson") {
    const url = httpsUrl(l.url);
    if (!url) throw new AddonError('"{name}" needs an https GeoJSON URL.', { name });
    return { kind: "geojson", id: slug(l.id, i), name, url, color: isHexColor(l.color) ? l.color : "#5b9cf6", opacity, attribution, visible };
  }
  throw new AddonError('"{name}" has an unknown type; use "raster" or "geojson".', { name });
}

type Tell = (text: string, vars?: Vars) => void;
const record = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function colorsOf(raw: unknown, read: ReadColor, tell: Tell): ThemeAddon["colors"] {
  const given = record(raw);
  const colors: ThemeAddon["colors"] = {};
  for (const name of Object.keys(given)) {
    if (!(THEME_SLOTS as readonly string[]).includes(name)) {
      tell('There is no color called "{what}". The add-on guide lists them all.', { what: name.slice(0, 40) });
      continue;
    }
    const c = read(given[name]);
    if (c) colors[name as ThemeSlot] = c;
    else tell('"{value}" isn\'t a color ("{what}").', { value: String(given[name]).slice(0, 60), what: name });
  }
  return colors;
}

/** One text, or a list of lines: JSON has no line breaks. */
function cssOf(raw: unknown, tell: Tell): string | undefined {
  if (raw === undefined) return undefined;
  const css = (Array.isArray(raw) && raw.every((l) => typeof l === "string") ? raw.join("\n") : typeof raw === "string" ? raw : "").replaceAll("\0", "");
  if (css.length > CSS_MAX) tell("The CSS was left out: it's longer than {n} KB.", { n: CSS_MAX / 1024 });
  else if (css.trim()) return css;
  else tell('"css" has to be text, or a list of lines.');
  return undefined;
}

function cornersOf(raw: unknown): ThemeAddon["corners"] {
  if (raw === "pill") return raw;
  const { panel, control } = record(raw);
  const own: Corners = {};
  if (typeof panel === "number") own.panel = num(panel, 0, 28, 10);
  if (typeof control === "number") own.control = num(control, 0, 20, 6);
  return Object.keys(own).length ? own : undefined;
}

/**
 * Validate a parsed `stormcentral.json`. Throws `AddonError` with a readable reason. What is only left out of a theme goes
 * to `notes`, for its author.
 */
export function parseAddon(raw: unknown, source: { id: string; homepage: string | null }, notes?: Note[]): Addon {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AddonError("That file isn't a Storm Central add-on.");
  const m = raw as Record<string, unknown>;
  const name = text(m.name, 60);
  if (!name) throw new AddonError('The add-on needs a "name".');
  const meta: AddonMeta = {
    id: source.id,
    name,
    author: text(m.author, 60),
    description: text(m.description, 240),
    homepage: source.homepage,
    version: text(m.version, 20),
  };
  if (m.type === "theme") {
    const tell: Tell = (words, vars) => void notes?.push({ text: words, vars });
    const read = colorReader(m.palette);
    const colors = colorsOf(m.colors, read, tell);
    const vivid = m.sky === "vivid";
    const followSun = m.base === "auto" || m.followSun === true;
    const base: Theme = m.base === "light" ? "light" : "dark";
    const css = cssOf(m.css, tell);
    const looks = looksOf(m, { read, colors, theme: followSun ? "light" : base, file: source.id, tell });
    // A vivid-sky theme may use the built-in colours as they are, and so may one with looks of its own.
    if (!Object.keys(colors).length && !vivid && !looks.page && !looks.parts && !css) throw new AddonError('The theme has no valid "colors" (hex values like "#2e3440").');
    let night: NightLooks | undefined;
    if (followSun && (m.night !== undefined || looks.page || looks.parts)) {
      const n = record(m.night);
      const own = { ...colors, ...colorsOf(n.colors, read, tell) };
      const all = { page: { ...record(m.page), ...record(n.page) }, parts: { ...record(m.parts), ...record(n.parts) } };
      // What's wrong by day was told already.
      const told = new Set(notes?.map((x) => JSON.stringify(x)));
      night = { colors: own, ...looksOf(all, { read, colors: own, theme: "dark", file: source.id, tell: (words, vars) => void (told.has(JSON.stringify({ text: words, vars })) || tell(words, vars)) }) };
    } else if (m.night !== undefined) tell('"night" is used only with "base": "auto".');
    const corners = cornersOf(m.corners);
    return {
      ...meta,
      type: "theme",
      base,
      colors,
      ...looks,
      ...(css ? { css } : {}),
      ...(night ? { night } : {}),
      ...(vivid ? { sky: "vivid" as const } : {}),
      ...(followSun ? { followSun: true } : {}),
      ...(m.font === "dot" || m.font === "humanist" ? { font: m.font } : {}),
      ...(m.icons === "dot" ? { icons: "dot" as const } : {}),
      ...(corners ? { corners } : {}),
    };
  }
  if (m.type === "plugin") {
    const layers = (Array.isArray(m.layers) ? m.layers : []).slice(0, MAX_LAYERS).map(parseLayer);
    if (!layers.length) throw new AddonError('The plugin has no "layers".');
    const seen = new Set<string>();
    for (const l of layers) {
      while (seen.has(l.id)) l.id = `${l.id}-x`;
      seen.add(l.id);
    }
    return { ...meta, type: "plugin", layers };
  }
  throw new AddonError('Set "type" to "theme" or "plugin".');
}

/** What a theme puts on the page while it's light or dark: CSS custom properties (only checked values ever get here), and the parts that have a look. */
export function themeLook(t: Pick<ThemeAddon, "colors" | "page" | "parts" | "night" | "corners">, theme: Theme): { vars: Record<string, string>; parts: string } {
  const now = theme === "dark" && t.night ? t.night : t;
  const vars: Record<string, string> = {};
  for (const slot of THEME_SLOTS) {
    const c = now.colors[slot];
    if (c && isHexColor(c)) vars[`--color-${slot}`] = c;
  }
  const panel = now.colors["surface-1"];
  if (panel && isHexColor(panel)) vars["--overlay-bg"] = `color-mix(in srgb, ${panel} 93%, transparent)`;
  const look = lookVars(now, now.colors, theme);
  const parts = [...look.parts];
  if (typeof t.corners === "object") {
    parts.push("corners");
    if (t.corners.panel != null) look.vars["--t-corner-panel"] = `${t.corners.panel}px`;
    if (t.corners.control != null) look.vars["--t-corner-control"] = `${t.corners.control}px`;
  }
  return { vars: { ...vars, ...look.vars }, parts: parts.join(" ") };
}
/** Its colours alone. */
export const themeVars = (t: Pick<ThemeAddon, "colors">): Record<string, string> => themeLook({ colors: t.colors }, "dark").vars;
