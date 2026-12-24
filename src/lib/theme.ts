import { sunPosition } from "@/lib/astro/sun";
import { setSystemBars, watchSystemBarInsets } from "@/lib/native/system-bars";

/** What the user picked in Settings. */
export type ThemePref = "system" | "light" | "dark";
/** What's on screen. */
export type Theme = "light" | "dark";

/**
 * The built-in frame (`--color-frame` in globals.css): the browser's bar colour
 * before the page runs, and the app windows' background while they load.
 */
export const FRAME_COLOR: Record<Theme, string> = { dark: "#101c34", light: "#12213c" };

export function resolveTheme(pref: ThemePref | undefined): Theme {
  if (pref === "light" || pref === "dark") return pref;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** The sun's height (degrees) above which a theme that follows it is light: civil twilight still counts as day. */
const LIGHT_ABOVE = -6;

/** Light or dark for a theme that follows the sun, at a place. */
export const sunTheme = (at: number, lat: number, lon: number): Theme => (sunPosition(new Date(at), lat, lon).altitude > LIGHT_ABOVE ? "light" : "dark");

/**
 * sunTheme() again, small enough to run before the page paints: the same
 * formulas as lib/astro (core.ts sunCoords and altitude) in one function of
 * the time and the place. lib/theme.test.ts holds the two together.
 */
const SUN_IS_UP = `function(ms,lat,lon){var r=Math.PI/180,s=Math.sin,c=Math.cos,d=ms/864e5-10957.5,o=r*23.4397,m=r*(357.5291+.98560028*d),l=m+r*(1.9148*s(m)+.02*s(2*m)+.0003*s(3*m)+102.9372)+Math.PI,e=Math.asin(s(o)*s(l)),h=r*(280.16+360.9856235*d+lon)-Math.atan2(s(l)*c(o),c(l));return Math.asin(s(r*lat)*s(e)+c(r*lat)*c(e)*c(h))>${LIGHT_ABOVE}*r}`;

/** Where the app opens before a place was ever picked (store/app-store DEFAULT_LOCATION). */
const FIRST_PLACE = "{lat:35.2226,lon:-97.4395}";

/**
 * What a theme add-on's own colours are, whichever half of the day they're shown in: light text on dark, or dark text on
 * light. "soft" is light with a text colour that is too pale to be the menu and the bars as it is.
 */
export type Palette = "dark" | "light" | "soft";

/** From 0 (black) to 2550 (white), for the hex forms that lib/addons/manifest lets through. */
function shade(hex: string): number {
  const n = parseInt((hex.length < 6 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1)).slice(0, 6), 16);
  return (n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255);
}
/** The palest text colour whose bars still carry small text (lib/theme-tokens.test.ts). */
const SOFT_INK = 500;

/** From the add-on's `surface-1` and `ink`; what it leaves out comes from the built-in theme. */
export function paletteOf(surface: string | undefined, ink: string | undefined, theme: Theme): Palette {
  const back = surface ? shade(surface) : theme === "light" ? 2550 : 0;
  const text = ink ? shade(ink) : theme === "light" ? 0 : 2550;
  return back <= text ? "dark" : text > SOFT_INK ? "soft" : "light";
}

/** paletteOf() for the boot script. lib/theme.test.ts holds the two together. */
const PALETTE = `function(s,i,l){function f(x){x=x.slice(1);if(x.length<5)x=x.replace(/./g,"$&$&");x=parseInt(x.slice(0,6),16);return(x>>16)*3+(x>>8&255)*6+(x&255)}s=s?f(s):l?2550:0;i=i?f(i):l?0:2550;return s<=i?"dark":i>${SOFT_INK}?"soft":"light"}`;
/** How much of a "soft" text colour the frame keeps, the rest is black: as in globals.css. */
const SOFT_FRAME = "45%";

/** `data-custom`: on while the theme sets any colour, with its palette. globals.css works out the frame and the sky from it. */
function markPalette() {
  const root = document.documentElement;
  const own = Array.from(root.style).some((n) => n.startsWith("--color-"));
  const get = (slot: string) => root.style.getPropertyValue(`--color-${slot}`).trim() || undefined;
  const next = own ? paletteOf(get("surface-1"), get("ink"), root.dataset.theme === "light" ? "light" : "dark") : undefined;
  if (next === root.dataset.custom) return;
  if (next) root.dataset.custom = next;
  else delete root.dataset.custom;
}

/** Put a theme on the document: tokens switch on `data-theme`, form controls on `color-scheme`. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  root.style.colorScheme = theme;
  markPalette();
  syncBars();
}

/** What is drawn along an edge of the window: the navy frame, the quiet-day sky, or the page itself. */
export type EdgeSurface = "frame" | "sky" | "page";
const EDGE_TOKEN: Record<EdgeSurface, string> = { frame: "--color-frame", sky: "--color-sky", page: "--color-canvas" };
/** Pages without the app's frame (broadcast, pop-out windows, not found) are "page" on both edges. */
let edges: { top: EdgeSurface; bottom: EdgeSurface } = { top: "page", bottom: "page" };

/** Set by the shell when what lies along the top or bottom edge changes; `null` when the shell goes away. */
export function setEdges(next: { top: EdgeSurface; bottom: EdgeSurface } | null) {
  edges = next ?? { top: "page", bottom: "page" };
  syncBars();
}

/** A computed colour ("rgb(18, 33, 60)", or "color(srgb 0.07 0.13 0.24)" for a color-mix) as "#rrggbb"; null for anything else. */
export function computedToHex(css: string): string | null {
  const m = /^(rgba?|color)\((?:srgb )?([^)]*)\)$/.exec(css.trim());
  if (!m) return null;
  const nums = m[2]!.split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  if (nums.length < 3 || nums.some((n) => !Number.isFinite(n))) return null;
  const scale = m[1] === "color" ? 255 : 1;
  return `#${nums.map((n) => Math.round(Math.min(255, Math.max(0, n * scale))).toString(16).padStart(2, "0")).join("")}`;
}

/** The colours tokens have right now, whatever theme set them and however they are worked out in the stylesheet. Read together: each reading makes the browser style the whole page. */
function tokenColors(...tokens: string[]): (string | null)[] {
  const probes = tokens.map((token) => {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;forced-color-adjust:none;transition:none;color:var(${token})`;
    return probe;
  });
  document.documentElement.append(...probes);
  const colors = probes.map((probe) => computedToHex(getComputedStyle(probe).color));
  for (const probe of probes) probe.remove();
  return colors;
}

/** The browser's bar and, in the Android app, the clock and navigation icons take the colour that is really there. */
function syncBars() {
  if (typeof document === "undefined") return;
  const [top, bottom] = tokenColors(EDGE_TOKEN[edges.top], EDGE_TOKEN[edges.bottom]);
  if (top) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
  if (top && bottom) setSystemBars(top, bottom);
  watchSystemBarInsets(syncBars);
}

const customProps = new Set<string>();

/**
 * Inline token overrides from a custom theme (see lib/addons). Inline styles on
 * <html> beat the `:root[data-theme]` blocks, so `null` falls back cleanly.
 */
export function applyCustomVars(vars: Record<string, string> | null) {
  const root = document.documentElement;
  const style = root.style;
  // Also clear what the boot script set before React took over.
  for (const name of [...customProps, ...Array.from(style).filter((n) => n.startsWith("--color-") || n === "--overlay-bg")]) style.removeProperty(name);
  customProps.clear();
  for (const [name, value] of Object.entries(vars ?? {})) {
    style.setProperty(name, value);
    customProps.add(name);
  }
  markPalette();
}

/**
 * Runs in <head> before the page paints, so a light-mode user never sees a
 * dark flash. Reads the persisted app store directly (key `stormcentral:v1`)
 * and any custom theme from the add-ons store (`stormcentral:addons:v1`);
 * only hex colours are applied, matching lib/addons/manifest. `data-custom`
 * (see markPalette) goes on here too, so an add-on's frame is right from
 * the first paint, and the browser's bar gets its colour: a dark palette's
 * surface-1, a light one's ink, as in globals.css. A theme that follows
 * the sun gets it from the saved place, or the one in the address, with no
 * network. The script stays on `window` for restoreBootTheme().
 */
export const THEME_BOOT_SCRIPT = `(window.__stormTheme=function(){try{var s=JSON.parse(localStorage.getItem("stormcentral:v1")||"{}").state||{};var p=s.theme;var t=p==="light"||p==="dark"?p:(window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");var r=document.documentElement;var a=(JSON.parse(localStorage.getItem("stormcentral:addons:v1")||"{}").state)||{};var c=null,b=null,y;(a.themes||[]).forEach(function(x){if(x&&x.id===a.activeTheme)c=x});if(c&&c.colors){t=c.base==="light"?"light":"dark";if(c.followSun||c.base==="auto"){var w=s.location||${FIRST_PLACE},q=/[?&]lat=(-?[\\d.]+)&lon=(-?[\\d.]+)/.exec((window.location||{}).search||"");t=(${SUN_IS_UP})(Date.now(),q?+q[1]:w.lat,q?+q[2]:w.lon)?"light":"dark"}var h=/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;for(var k in c.colors){if(/^[a-z0-9-]+$/.test(k)&&h.test(c.colors[k])){r.style.setProperty("--color-"+k,c.colors[k]);y=1}}if(y){var g=function(n){return h.test(c.colors[n])?c.colors[n]:null};y=r.dataset.custom=(${PALETTE})(g("surface-1"),g("ink"),t==="light");b=g(y==="dark"?"surface-1":"ink");if(y==="soft")b="color-mix(in srgb, "+b+" ${SOFT_FRAME}, #000000)"}if(h.test(c.colors["surface-1"]))r.style.setProperty("--overlay-bg","color-mix(in srgb, "+c.colors["surface-1"]+" 93%, transparent)");if(c.sky==="vivid")r.dataset.sky="vivid";if(c.font==="dot")r.dataset.font="dot";if(c.icons==="dot")r.dataset.icons="dot";if(c.corners==="pill")r.dataset.corners="pill"}r.dataset.theme=t;r.style.colorScheme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",b||(t==="light"?"${FRAME_COLOR.light}":"${FRAME_COLOR.dark}"))});}catch(e){}})();`;

declare global {
  interface Window {
    __stormTheme?: () => void;
  }
}

/**
 * Runs the boot script's work again, for a layout effect on the first render:
 * when the server's markup doesn't match (the sky drawn for another time of
 * day), React starts <html> over with the server's attributes, and the page
 * would paint in the built-in dark theme until the stores are read.
 */
export function restoreBootTheme() {
  window.__stormTheme?.();
}
