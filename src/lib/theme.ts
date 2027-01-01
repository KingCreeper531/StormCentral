import { isNativeApp } from "@/lib/platform";
import { untilThere } from "@/lib/until-there";

/** What the user picked in Settings. */
export type ThemePref = "system" | "light" | "dark";
/** What's on screen. */
export type Theme = "light" | "dark";

export function resolveTheme(pref: ThemePref | undefined): Theme {
  if (pref === "light" || pref === "dark") return pref;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/**
 * What a theme add-on's own colours are, whichever half of the day they're shown in: light text on dark, or dark text on
 * light. "soft" is light with a text colour that is too pale to be the menu and the bars as it is.
 */
export type Palette = "dark" | "light" | "soft";

/** The theme that's on the page now. */
export const shownTheme = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

/** From 0 (black) to 2550 (white), for the hex forms that lib/addons/manifest lets through. */
function shade(hex: string): number {
  const n = parseInt((hex.length < 6 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1)).slice(0, 6), 16);
  return (n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255);
}
/** The palest text colour whose bars still carry small text (lib/theme-tokens.test.ts). */
export const SOFT_INK = 500;

/** From the add-on's `surface-1` and `ink`; what it leaves out comes from the built-in theme. */
export function paletteOf(surface: string | undefined, ink: string | undefined, theme: Theme): Palette {
  const back = surface ? shade(surface) : theme === "light" ? 2550 : 0;
  const text = ink ? shade(ink) : theme === "light" ? 0 : 2550;
  return back <= text ? "dark" : text > SOFT_INK ? "soft" : "light";
}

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

const loadBars = untilThere(() => import("@/lib/native/system-bars"));
let barsCode: ReturnType<typeof loadBars> | undefined;
/** What lies behind the Android app's two bars right now. */
let behind: (string | null | undefined)[] = [];

/** The browser's bar and, in the Android app, the clock and navigation icons take the colour that is really there. */
function syncBars() {
  if (typeof document === "undefined") return;
  const [top, bottom] = tokenColors(EDGE_TOKEN[edges.top], EDGE_TOKEN[edges.bottom]);
  if (top) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
  if (!isNativeApp()) return;
  // Only the Android app has these bars. It loads the website, so their code can be late: the icons then take the colours of that moment.
  behind = [top, bottom];
  void (barsCode ??= loadBars()).then((bars) => {
    const [above, below] = behind;
    if (above && below) bars.setSystemBars(above, below);
    bars.watchSystemBarInsets(syncBars);
  });
}

const customProps = new Set<string>();

/**
 * Inline token overrides from a custom theme (see lib/addons). Inline styles on
 * <html> beat the `:root[data-theme]` blocks, so `null` falls back cleanly.
 */
export function applyCustomVars(vars: Record<string, string> | null, parts = "") {
  const root = document.documentElement;
  // The parts of the app that have a look of the theme's (globals.css).
  if (parts) root.dataset.parts = parts;
  else delete root.dataset.parts;
  const style = root.style;
  // Also clear what the boot script set before React took over.
  for (const name of [...customProps, ...Array.from(style).filter((n) => /^--(?:color-|t-|overlay-bg$)/.test(n))]) style.removeProperty(name);
  customProps.clear();
  for (const [name, value] of Object.entries(vars ?? {})) {
    style.setProperty(name, value);
    customProps.add(name);
  }
  markPalette();
}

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
