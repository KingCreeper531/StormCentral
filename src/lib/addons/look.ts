/**
 * What a theme add-on can do beyond plain colours: colour names and arithmetic, a page background, and a look (gradients,
 * gloss, shadows, borders) for each part of the app. Still data, never code: everything here is taken apart, checked and
 * written anew, so no text of a theme's own reaches the stylesheet. Two things no theme can do: change a warning's
 * colours, and put text on a ground it can't be read on. Such a part is left out, and its author is told.
 */
import type { Vars } from "@/lib/i18n/core";
import { paletteOf, type Theme } from "@/lib/theme";

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export const isHexColor = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** What a theme's author should know: something was left out, and why. `text` is what gets translated. */
export interface Note {
  text: string;
  vars?: Vars;
}
type Tell = (text: string, vars?: Vars) => void;

/** Red, green and blue from 0 to 255, and how solid it is from 0 to 1. */
type Rgba = [number, number, number, number];

function rgba(hex: string): Rgba {
  const h = hex.length < 6 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1);
  const at = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [at(0), at(2), at(4), h.length === 8 ? at(6) / 255 : 1];
}
const two = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
const hex = ([r, g, b, a]: Rgba) => `#${two(r)}${two(g)}${two(b)}${a < 1 ? two(a * 255) : ""}`;
const blend = (a: Rgba, b: Rgba, part: number): Rgba => a.map((v, i) => v + (b[i]! - v) * part) as Rgba;

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
/** "40%" or 40, from 0 to 100. */
function percent(v: unknown): number | null {
  const n = typeof v === "string" && /^\s*\d{1,3}(?:\.\d+)?%\s*$/.test(v) ? parseFloat(v) : v;
  return num(n, 0, 100);
}
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The parts of "a, mix(b, c, 20%), d" between its own commas. */
function args(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && !depth) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, s.slice(from)].map((x) => x.trim());
}

export type ReadColor = (raw: unknown) => string | null;

/**
 * Reads a theme's colours as hex: "#1fb6ff", "$aqua" from its own `palette`, and mix(a, b, 30%), lighten(a, 20%),
 * darken(a, 20%) and alpha(a, 60%) of any of these. Null for everything else.
 */
export function colorReader(palette: unknown): ReadColor {
  const own = isObject(palette) ? palette : {};
  // Each name is worked out once; while it is, it counts as unknown, so names that go in circles end here.
  const known = new Map<string, Rgba | null>();
  const read = (raw: unknown, depth: number): Rgba | null => {
    if (typeof raw !== "string" || raw.length > 300 || depth > 12) return null;
    const s = raw.trim();
    if (HEX.test(s)) return rgba(s);
    if (s[0] === "$") {
      const name = s.slice(1);
      if (!known.has(name)) {
        known.set(name, null);
        if (Object.hasOwn(own, name)) known.set(name, read(own[name], depth + 1));
      }
      return known.get(name) ?? null;
    }
    const call = /^(mix|lighten|darken|alpha)\(([\s\S]*)\)$/.exec(s);
    if (!call) return null;
    const list = args(call[2]!);
    const part = percent(list.at(-1));
    const first = read(list[0], depth + 1);
    if (list.length !== (call[1] === "mix" ? 3 : 2) || part == null || !first) return null;
    if (call[1] === "alpha") return [first[0], first[1], first[2], first[3] * (part / 100)];
    const other: Rgba | null = call[1] === "mix" ? read(list[1], depth + 1) : call[1] === "lighten" ? [255, 255, 255, first[3]] : [0, 0, 0, first[3]];
    return other && blend(first, other, part / 100);
  };
  return (raw) => {
    if (isHexColor(raw)) return raw;
    const c = read(raw, 0);
    return c && hex(c);
  };
}

/** A colour and where it stands on the way, in percent. */
export type Stop = [color: string, at: number];
export type Layer = string | { type: "linear"; angle: number; stops: Stop[] } | { type: "radial"; at: [number, number]; radius?: number; stops: Stop[] };
export interface Shadow {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset?: boolean;
}
/** The parts of the app a theme can give a look. Warnings aren't among them. */
export const PARTS = ["panel", "overlay", "bar", "button", "primary", "field"] as const;
export type Part = (typeof PARTS)[number];
export interface Look {
  /** From the top one down, like in CSS. Left out: the part's own colour. */
  fill?: Layer[];
  border?: string;
  shadow?: Shadow[];
  /** A bright upper half, from 0 to 1. */
  gloss?: number;
  /** Frosted glass, in pixels (bars and what lies over the map). */
  blur?: number;
  /** The words on it (buttons only). */
  text?: string;
}
export interface Page {
  fill?: Layer[];
  /** A picture under the fill, kept on GitHub beside the theme. */
  image?: string;
}
export interface Looks {
  page?: Page;
  parts?: Partial<Record<Part, Look>>;
}
export type Colors = Partial<Record<string, string>>;

const MAX_LAYERS = 12;
const MAX_STOPS = 8;
const MAX_SHADOWS = 4;
/** What small text needs on its ground (WCAG AA). */
const TEXT_CONTRAST = 4.5;

function stopsOf(raw: unknown, read: ReadColor): Stop[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_STOPS) return null;
  const out: Stop[] = [];
  for (const [i, s] of raw.entries()) {
    const color = read(Array.isArray(s) ? s[0] : s);
    const at = Array.isArray(s) && s.length > 1 ? percent(s[1]) : (i / (raw.length - 1)) * 100;
    if (!color || at == null) return null;
    out.push([color, Math.round(at * 100) / 100]);
  }
  return out;
}

function layerOf(raw: unknown, read: ReadColor): Layer | null {
  if (typeof raw === "string") return read(raw);
  if (!isObject(raw)) return null;
  const stops = stopsOf(raw.stops, read);
  if (!stops) return null;
  if (raw.type === "radial") {
    const at = Array.isArray(raw.at) ? raw.at : [];
    const radius = num(raw.radius, 2, 4000);
    return { type: "radial", at: [percent(at[0]) ?? 50, percent(at[1]) ?? 50], ...(radius != null && { radius }), stops };
  }
  return { type: "linear", angle: num(raw.angle, -360, 360) ?? 180, stops };
}

function fillOf(raw: unknown, read: ReadColor, what: string, tell: Tell): Layer[] | undefined {
  if (raw === undefined) return undefined;
  const list = (Array.isArray(raw) ? raw : [raw]).slice(0, MAX_LAYERS).map((l) => layerOf(l, read));
  const good = list.filter((l): l is Layer => l != null);
  if (good.length < list.length) tell('A layer of "{what}" was left out. It needs a color, or "stops" with 2 to {n} colors.', { what, n: MAX_STOPS });
  return good.length ? good : undefined;
}

function shadowsOf(raw: unknown, read: ReadColor, what: string, tell: Tell): Shadow[] | undefined {
  if (raw === undefined) return undefined;
  const out: Shadow[] = [];
  for (const s of (Array.isArray(raw) ? raw : [raw]).slice(0, MAX_SHADOWS)) {
    const color = isObject(s) ? read(s.color) : null;
    if (!isObject(s) || !color) {
      tell('A shadow of "{what}" was left out. It needs a color.', { what });
      continue;
    }
    const inset = s.inset === true;
    // An inner shadow is drawn on the part's own ground: only along its edge, where no words are.
    const far = inset ? 6 : 40;
    out.push({ x: num(s.x, -far, far) ?? 0, y: num(s.y, -far, far) ?? 0, blur: num(s.blur, 0, inset ? 8 : 60) ?? 0, spread: num(s.spread, inset ? 0 : -20, inset ? 3 : 20) ?? 0, color, ...(inset && { inset }) });
  }
  return out.length ? out : undefined;
}

/** What a theme leaves out comes from the built-in one (globals.css; lib/theme-tokens.test.ts holds the two together). */
export const BUILT_IN: Record<Theme, Record<"canvas" | "surface-1" | "surface-2" | "ink" | "ink-2" | "ink-3", string>> = {
  dark: { canvas: "#000000", "surface-1": "#0e0f11", "surface-2": "#16181b", ink: "#ececed", "ink-2": "#a8acb3", "ink-3": "#80858d" },
  light: { canvas: "#f3f4f6", "surface-1": "#ffffff", "surface-2": "#f5f6f8", ink: "#111316", "ink-2": "#474c54", "ink-3": "#61666e" },
};
/** The menu and the bars without a colour of the theme's. */
const NAVY = { dark: "#101c34", light: "#12213c", texts: ["#ffffff", "#b1bed5"] };

/** What is under a part's look when it has no fill of its own, and the words that stand on it. */
function groundOf(part: Part, colors: Colors, theme: Theme): { ground: string; texts: string[] } {
  const get = (slot: keyof (typeof BUILT_IN)["dark"]) => colors[slot] ?? BUILT_IN[theme][slot];
  if (part === "bar") {
    if (!Object.keys(colors).length) return { ground: NAVY[theme], texts: NAVY.texts };
    const palette = paletteOf(colors["surface-1"], colors.ink, theme);
    const mix = (a: string, b: string, part: number) => hex(blend(rgba(a), rgba(b), part));
    // The same sums as in globals.css (data-custom).
    if (palette === "dark") return { ground: get("surface-1"), texts: [get("ink"), mix(get("ink-2"), get("ink"), 0.25)] };
    const ground = palette === "soft" ? mix(get("ink"), "#000000", 0.55) : get("ink");
    return { ground, texts: [get("surface-1"), mix(get("surface-1"), ground, 0.28)] };
  }
  if (part === "primary") return { ground: get("ink"), texts: [get("canvas")] };
  return { ground: get(part === "button" || part === "field" ? "surface-2" : "surface-1"), texts: [get("ink"), get("ink-2"), get("ink-3")] };
}

const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/**
 * The darkest and the lightest a fill can be anywhere, whatever lies behind it: channel by channel, layer by layer from
 * black and from white. Between two stops every channel is between theirs, so nothing on the way is outside.
 */
function reach(fill: Layer[], gloss: number): [number, number] {
  let lo = [0, 0, 0];
  let hi = [255, 255, 255];
  const over = (c: Rgba, under: number[]) => under.map((v, i) => v + (c[i]! - v) * c[3]);
  for (const layer of [...fill].reverse()) {
    const colors = typeof layer === "string" ? [layer] : layer.stops.map((s) => s[0]);
    const darkest = colors.map((c) => over(rgba(c), lo));
    const lightest = colors.map((c) => over(rgba(c), hi));
    lo = lo.map((_, i) => Math.min(...darkest.map((c) => c[i]!)));
    hi = hi.map((_, i) => Math.max(...lightest.map((c) => c[i]!)));
  }
  return [light(lo), light(over([255, 255, 255, gloss], hi))];
}
/** How well words of a colour can be read on all of a fill, from 1 (not at all) to 21. */
function contrast(text: string, [lo, hi]: [number, number]): number {
  const t = light(rgba(text).slice(0, 3));
  return t > hi ? (t + 0.05) / (hi + 0.05) : t < lo ? (lo + 0.05) / (t + 0.05) : 1;
}

/** The words of a button: the theme's own choice, or else its text colour, black or white, whichever can be read first. */
function wordsOn(look: Look, texts: string[], area: [number, number]): string {
  const choice = look.text ? [look.text] : [texts[0]!, "#000000", "#ffffff"];
  return choice.find((c) => contrast(c, area) >= TEXT_CONTRAST) ?? choice[0]!;
}
const OWN_WORDS: readonly Part[] = ["button", "primary"];

function readable(part: Part, look: Look, colors: Colors, theme: Theme): number {
  const { ground, texts } = groundOf(part, colors, theme);
  const area = reach(look.fill ?? [ground], look.gloss ?? 0);
  if (OWN_WORDS.includes(part)) return contrast(wordsOn(look, texts, area), area);
  // Its quieter words are as strong as the others where they'd be lost (lookVars).
  if (part === "bar") return contrast(texts[0]!, area);
  // Muted words (the third) may be fainter, as in the built-in themes: counted as far as they'd pass as large text.
  return Math.min(...texts.map((c, i) => contrast(c, area) * (i === 2 ? TEXT_CONTRAST / 3 : 1)));
}

/** A picture kept on GitHub: beside the theme's own file, or a raw link. Nothing else: everyone who wears the theme loads it. */
function imageOf(raw: unknown, file: string): string | null {
  if (typeof raw !== "string" || raw.length > 500) return null;
  try {
    const u = new URL(raw, file.startsWith("https://") ? file : undefined);
    const ok = u.protocol === "https:" && /^(?:raw|gist)\.githubusercontent\.com$/.test(u.host) && /^[\w./%@~+-]+\.(?:png|jpe?g|webp|avif)$/i.test(u.pathname);
    return ok ? `https://${u.host}${u.pathname}` : null;
  } catch {
    return null;
  }
}

/** Reads `page` and `parts` of a theme (or of its night). `colors` are the ones it has then. */
export function looksOf(raw: Record<string, unknown>, o: { read: ReadColor; colors: Colors; theme: Theme; file: string; tell: Tell }): Looks {
  const { read, tell } = o;
  const out: Looks = {};
  if (isObject(raw.page)) {
    const fill = fillOf(raw.page.fill, read, "page", tell);
    const image = raw.page.image === undefined ? null : imageOf(raw.page.image, o.file);
    if (raw.page.image !== undefined && !image) tell("The page's picture was left out. It has to be a PNG, JPG, WebP or AVIF on GitHub: a file beside the theme, or a raw.githubusercontent.com link.");
    if (fill || image) out.page = { ...(fill && { fill }), ...(image && { image }) };
  }
  const given = isObject(raw.parts) ? raw.parts : {};
  for (const name of Object.keys(given)) if (!(PARTS as readonly string[]).includes(name)) tell('There is no part called "{what}". Parts: {parts}.', { what: name.slice(0, 40), parts: PARTS.join(", ") });
  for (const part of PARTS) {
    const g = given[part];
    if (!isObject(g)) continue;
    const look: Look = {};
    const fill = fillOf(g.fill, read, part, tell);
    if (fill) look.fill = fill;
    for (const key of ["border", "text"] as const) {
      if (g[key] === undefined) continue;
      const c = read(g[key]);
      if (c) look[key] = c;
      else tell('"{value}" isn\'t a color ("{what}").', { value: String(g[key]).slice(0, 60), what: `${part}.${key}` });
    }
    const shadow = shadowsOf(g.shadow, read, part, tell);
    if (shadow) look.shadow = shadow;
    const gloss = num(g.gloss, 0, 1);
    if (gloss) look.gloss = gloss;
    const blur = num(g.blur, 0, 24);
    if (blur != null && (part === "bar" || part === "overlay")) look.blur = blur;
    if (!Object.keys(look).length) continue;
    const seen = readable(part, look, o.colors, o.theme);
    if (seen >= TEXT_CONTRAST) (out.parts ??= {})[part] = look;
    else tell('"{part}" was left out ({theme}): its text is too hard to read on it. Contrast {seen}, needed {needed}.', { part, theme: o.theme, seen: (Math.floor(seen * 10) / 10).toFixed(1), needed: TEXT_CONTRAST });
  }
  return out;
}

const stops = (list: Stop[]) => list.map(([c, at]) => `${c} ${at}%`).join(", ");
const layerCss = (l: Layer) =>
  typeof l === "string"
    ? `linear-gradient(${l}, ${l})`
    : l.type === "linear"
      ? `linear-gradient(${l.angle}deg, ${stops(l.stops)})`
      : `radial-gradient(${l.radius == null ? "farthest-corner" : `circle ${l.radius}px`} at ${l.at[0]}% ${l.at[1]}%, ${stops(l.stops)})`;
const glossCss = (g: number) => `linear-gradient(180deg, ${hex([255, 255, 255, g])} 0%, ${hex([255, 255, 255, g * 0.4])} 50%, #ffffff00 50%)`;
const shadowCss = (s: Shadow) => `${s.inset ? "inset " : ""}${s.x}px ${s.y}px ${s.blur}px ${s.spread}px ${s.color}`;

/** The looks as `--t-…` properties, and the parts that have one (`data-parts` on <html>): globals.css draws them. */
export function lookVars(l: Looks, colors: Colors, theme: Theme): { vars: Record<string, string>; parts: string[] } {
  const vars: Record<string, string> = {};
  const parts: string[] = [];
  const { page, parts: looks = {} } = l;
  // Panels stand apart only from a page that is a ground of its own: a look for them makes one of the plain canvas.
  if (page || looks.panel) {
    parts.push("page");
    const ground = colors.canvas ?? BUILT_IN[theme].canvas;
    vars["--t-page"] = [...(page?.fill ?? []).map(layerCss), ...(page?.image ? [`url("${page.image}") center / cover no-repeat`] : []), layerCss(ground)].join(", ");
  }
  for (const part of PARTS) {
    const look = looks[part];
    if (!look) continue;
    parts.push(part);
    const { ground, texts } = groundOf(part, colors, theme);
    const fill = look.fill ?? [ground];
    vars[`--t-${part}-fill`] = [...(look.gloss ? [glossCss(look.gloss)] : []), ...fill.map(layerCss)].join(", ");
    if (look.border) vars[`--t-${part}-border`] = look.border;
    if (look.shadow) vars[`--t-${part}-shadow`] = look.shadow.map(shadowCss).join(", ");
    if (look.blur != null) vars[`--t-${part}-blur`] = look.blur ? `blur(${look.blur}px)` : "none";
    const area = reach(fill, look.gloss ?? 0);
    if (OWN_WORDS.includes(part)) vars[`--t-${part}-text`] = wordsOn(look, texts, area);
    if (part === "bar") vars["--t-bar-quiet"] = contrast(texts[1]!, area) >= TEXT_CONTRAST ? texts[1]! : texts[0]!;
  }
  return { vars, parts };
}
