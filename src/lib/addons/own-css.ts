/**
 * A theme's own CSS. It comes from strangers and lies on a page that shows warnings, so it's never used as it is: the
 * browser takes it apart, what a theme may do is picked out, and a new sheet is written from that. Three promises:
 *  - it stands still while a red or orange warning is on the page, and never reaches a warning's row or a map;
 *  - it can't load anything or send anything anywhere (pictures only inside the text, as data: links);
 *  - it can't take the app's own things away or move them, only colour and trim them. What it may place freely are
 *    ornaments (::before and ::after), and no finger ever lands on those.
 */
import type { Note } from "./look";

/** The grounds only an act-now warning has (globals.css), the bar that says so on every page (also when the list can't be had), and a warning's own window. */
const WARNING = ".on-warn, .on-urgent, .bg-warn, .bg-warn-2, .bg-urgent-2, [data-red-bar], [data-real-warning], [data-practice]";
/** A lesser warning's row lies above every ornament (they get no higher than 0), in the layer that gives way to the row's own rules. */
const ABOVE = "@layer base { [data-warning-line] { position: relative; z-index: 1; } }";
export const SCOPE = `@scope (:root:not(:has(${WARNING}))) to (${WARNING}, [data-warning-line], .maplibregl-map)`;

const PLAIN =
  /^(?:color|background(?:-.+)?|border(?:-.+)?|outline(?:-.+)?|(?:box|text)-shadow|text-(?:transform|underline-offset|decoration(?:-.+)?)|font-(?:family|weight|style|stretch|variant(?:-.+)?|feature-settings|variation-settings)|(?:letter|word)-spacing|padding(?:-.+)?|(?:row-|column-)?gap|(?:accent|caret|scrollbar)-color|transition(?:-.+)?|animation(?:-.+)?)$/;
const ORNAMENT =
  /^(?:top|right|bottom|left|inset(?:-.+)?|(?:min-|max-)?(?:width|height|inline-size|block-size)|aspect-ratio|transform(?:-.+)?|translate|rotate|scale|opacity|filter|(?:-webkit-)?backdrop-filter|(?:-webkit-)?mask(?:-.+)?|clip-path|mix-blend-mode|display)$/;
const OWN_NAME = /^--my-[a-z0-9-]+$/i;
/** Shorthands that hold a var() have no longhands to read, so they're asked for themselves. */
const SHORT = ["background", "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-width", "border-style", "border-radius", "border-image", "outline", "padding", "gap", "inset", "transition", "animation", "text-decoration", "font-variant", "mask", "overflow"];

const PICTURE = /url\("data:image\/(?:png|jpe?g|webp|avif|gif|svg\+xml)[;,][^"]*"\)/gi;
/** Every way a value could ask for something from elsewhere. An escape could spell one of them, so there are none. */
const ASKS = /\\|(?:url|src|image|image-set|cross-fade|element|paint|attr)\s*\(/i;
export const harmless = (value: string) => !ASKS.test(value.replace(PICTURE, ""));
/** An ornament shows signs, not words: a theme can't say "No warnings". */
const SIGNS = /^(?:none|normal|(?:"[^"\\\p{L}\p{N}]{0,8}")|(?:'[^'\\\p{L}\p{N}]{0,8}'))$/u;

/** May a theme set this, on an ornament or on a thing of the app's? */
export function allowed(name: string, value: string, ornament: boolean): boolean {
  if (name.startsWith("--")) return OWN_NAME.test(name) && harmless(value);
  if (name === "content") return ornament && SIGNS.test(value);
  if (!harmless(value)) return false;
  if (name === "z-index") return ornament && /^(?:-1|0|auto)$/.test(value);
  // To hold an ornament, and to cut it off at round corners.
  if (name === "position") return value === "relative" || (ornament && value === "absolute");
  if (!ornament && /^overflow(?:-[xy])?$/.test(name)) return value === "clip";
  return PLAIN.test(name) || (ornament && ORNAMENT.test(name));
}

const ORNAMENTS = /(?<!\\)::?(?:before|after)$/;
/** Every selector of the list is an ornament's. */
export const isOrnament = (selector: string) => splitList(selector).every((s) => ORNAMENTS.test(s.trim()));
function splitList(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") i++;
    else if ("([".includes(s[i]!)) depth++;
    else if (")]".includes(s[i]!)) depth--;
    else if (s[i] === "," && !depth) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, s.slice(from)];
}

interface Style {
  readonly length: number;
  [i: number]: string;
  getPropertyValue: (name: string) => string;
}
/** The few things of the browser's own rules that are read here. */
export interface Rule {
  selectorText?: string;
  style?: Style;
  media?: { mediaText: string };
  name?: string;
  keyText?: string;
  cssRules?: ArrayLike<Rule>;
  cssText?: string;
}

function declarations(style: Style, ornament: boolean, far: ReadonlySet<string>, drop: (what: string) => void): string {
  const out = new Map<string, string>();
  for (let i = 0; i < style.length; i++) {
    let name = style[i]!;
    let value = style.getPropertyValue(name).trim();
    if (!value && !name.startsWith("--")) {
      const short = SHORT.filter((s) => name.startsWith(s) || s === "gap" || s === "inset").find((s) => style.getPropertyValue(s).trim());
      if (!short) continue;
      name = short;
      value = style.getPropertyValue(short).trim();
    }
    if (out.has(name)) continue;
    // Movements that hide or shift are for ornaments only, by whatever name they're called.
    const moves = !ornament && /^animation/.test(name) && (/var\(/i.test(value) || value.split(/[\s,]+/).some((w) => far.has(w)));
    if (allowed(name, value, ornament) && !moves) out.set(name, value);
    else drop(name === "content" || harmless(value) ? name : `${name}: ${value.slice(0, 40)}`);
  }
  // Without "!important": it was the theme's wish, and the app's own rules keep the last word.
  return [...out].map(([n, v]) => `${n}: ${v};`).join(" ") + (ornament && out.size ? " pointer-events: none;" : "");
}

/** The rules a theme may have, written anew. `drop` hears of every thing that isn't among them. */
export function rewrite(rules: ArrayLike<Rule>, drop: (what: string) => void): string {
  const list = Array.from(rules);
  const isFrames = (r: Rule) => r.name != null && !r.style && !!r.cssRules;
  const named = (name: string) => /^my-[a-z0-9-]+$/i.test(name);
  /** Keyframes that use what only ornaments may. */
  const far = new Set<string>();
  const nothing = () => {};
  const collect = (from: Rule[]) => {
    for (const r of from) {
      if (r.media && r.cssRules) collect(Array.from(r.cssRules));
      if (!isFrames(r) || !named(r.name!)) continue;
      const steps = Array.from(r.cssRules!);
      let more = false;
      for (const s of steps) if (s.style) declarations(s.style, false, far, () => (more = true));
      if (more) far.add(r.name!);
    }
  };
  collect(list);
  const write = (r: Rule, ornament: boolean): string => {
    if (r.selectorText != null && r.style) {
      const own = ornament || isOrnament(r.selectorText);
      const inside = [declarations(r.style, own, far, drop), ...Array.from(r.cssRules ?? [], (x) => write(x, own && isOrnament(x.selectorText ?? "")))].filter(Boolean).join(" ");
      return inside && `${r.selectorText} { ${inside} }`;
    }
    if (r.media && r.cssRules) {
      const inside = Array.from(r.cssRules, (x) => write(x, ornament)).filter(Boolean).join("\n");
      return inside && `@media ${r.media.mediaText} { ${inside} }`;
    }
    if (isFrames(r) && named(r.name!)) {
      const steps = Array.from(r.cssRules!, (s) => (s.style && s.keyText ? `${s.keyText} { ${declarations(s.style, true, far, nothing).replace(" pointer-events: none;", "")} }` : ""));
      return `@keyframes ${r.name} { ${steps.join(" ")} }`;
    }
    drop((r.cssText ?? "").slice(0, 40).split("{")[0]!.trim() || "@");
    return "";
  };
  const written = list.map((r) => [isFrames(r), write(r, false)] as const).filter(([, css]) => css);
  const frames = written.filter(([f]) => f).map(([, css]) => css);
  const scoped = written.filter(([f]) => !f).map(([, css]) => css);
  return [...frames, ...(scoped.length ? [ABOVE, `@media screen {\n${SCOPE} {\n${scoped.join("\n")}\n}\n}`] : [])].join("\n");
}

/** What is left of a theme's CSS after the check, and what was left out of it. Needs the browser's own reader. */
export function readCss(css: string, notes?: Note[]): string {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const gone = new Set<string>();
  const safe = rewrite(sheet.cssRules as unknown as ArrayLike<Rule>, (what) => gone.add(what));
  if (css.trim() && !sheet.cssRules.length) notes?.push({ text: "There is no CSS rule in it that the browser can read." });
  for (const what of [...gone].slice(0, 10)) notes?.push({ text: 'CSS: "{what}" was left out. The add-on guide says what a theme can use.', vars: { what } });
  return safe;
}

let sheet: CSSStyleSheet | null = null;
/** Puts a theme's CSS on the page, in place of the one before. */
export function wearCss(css: string | undefined) {
  const others = document.adoptedStyleSheets.filter((s) => s !== sheet);
  sheet = null;
  if (css) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(readCss(css));
  }
  document.adoptedStyleSheets = sheet ? [...others, sheet] : others;
}
