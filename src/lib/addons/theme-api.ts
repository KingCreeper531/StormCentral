/**
 * `window.stormcentral.theme`: the same themes as in a stormcentral.json, put on from a script of one's own (the browser's
 * console, a user script, a stream tool). It takes data and nothing else, through the same checks, and what it puts on is
 * gone when the page is loaded again, unless someone keeps it. There as soon as an add-on is installed or Settings →
 * Add-ons was opened. Described in examples/addons/README.md.
 */
import type { StoreApi } from "zustand";
import { shownTheme } from "@/lib/theme";
import { fill } from "@/lib/i18n/core";
import { PARTS, type Note } from "./look";
import { readCss } from "./own-css";
import { AddonError, parseAddon, THEME_SLOTS, type ThemeAddon } from "./manifest";

interface Themes {
  trial: ThemeAddon | null;
  themes: ThemeAddon[];
  activeTheme: string | null;
  setTrial: (t: ThemeAddon | null) => void;
  install: (t: ThemeAddon) => void;
}
export interface Checked {
  ok: boolean;
  /** What was left out, or why it can't be used. */
  notes: string[];
}

/** A theme that was made on this device, by its name: kept again, it replaces itself. */
const ownId = (name: string) => `own:${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`;
export const isOwn = (t: ThemeAddon) => t.id.startsWith("own:");

/** A theme someone is writing, as text or as an object. Throws AddonError when it can't be one. */
export function readTheme(raw: unknown, notes?: Note[]): ThemeAddon {
  let m = raw;
  if (typeof raw === "string") {
    try {
      m = JSON.parse(raw);
    } catch (e) {
      throw new AddonError("That isn't valid JSON yet: {why}", { why: e instanceof Error ? e.message.slice(0, 160) : "" });
    }
  }
  const t = parseAddon(m && typeof m === "object" && !Array.isArray(m) ? { type: "theme", name: "My theme", ...m } : m, { id: "own", homepage: null }, notes);
  if (t.type !== "theme") throw new AddonError("That's a plugin. Only themes can be tried here.");
  return { ...t, id: ownId(t.name) };
}

/** A theme as its author would write it, to go on from. */
export function themeFile(t: ThemeAddon): Record<string, unknown> {
  const { name, author, description, version, base, followSun, colors, page, parts, css, night, sky, font, icons, corners } = t;
  const all = { type: "theme", name, author, description, version, base: followSun ? "auto" : base, sky, font, icons, corners, colors, page, parts, night, css: css?.split("\n") };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v != null));
}

export function makeThemeApi(store: Pick<StoreApi<Themes>, "getState" | "subscribe">) {
  const worn = () => {
    const s = store.getState();
    return s.trial ?? s.themes.find((t) => t.id === s.activeTheme) ?? null;
  };
  const read = (raw: unknown, wear: boolean): Checked => {
    const notes: Note[] = [];
    try {
      const t = readTheme(raw, notes);
      if (t.css && typeof CSSStyleSheet !== "undefined") readCss(t.css, notes);
      if (wear) store.getState().setTrial(t);
      return { ok: true, notes: notes.map((n) => fill(n.text, n.vars)) };
    } catch (e) {
      return { ok: false, notes: [e instanceof Error ? e.message : String(e)] };
    }
  };
  const current = () => {
    const t = worn();
    return t && structuredClone(themeFile(t));
  };
  return Object.freeze({
    version: 1,
    slots: THEME_SLOTS,
    parts: PARTS,
    /** Says what would be left out, and puts nothing on. */
    check: (theme: unknown) => read(theme, false),
    /** Puts a theme on until the page is loaded again. */
    try: (theme: unknown) => read(theme, true),
    /** Changes some colours of the theme that's on, by day and at night. */
    colors: (colors: Record<string, string>, palette?: Record<string, string>) => {
      const now = (current() ?? { name: "My colors", base: shownTheme() }) as Record<string, Record<string, unknown> | undefined>;
      return read({ ...now, palette, colors: { ...now.colors, ...colors }, ...(now.night && { night: { ...now.night, colors: { ...(now.night.colors as object), ...colors } } }) }, true);
    },
    /** Keeps the theme that's being tried, on this device. */
    keep: (): Checked => {
      const { trial, install } = store.getState();
      try {
        if (trial) install(trial);
        return { ok: !!trial, notes: [] };
      } catch (e) {
        return { ok: false, notes: [e instanceof Error ? e.message : String(e)] };
      }
    },
    /** Back to the theme that was on before. */
    reset: () => store.getState().setTrial(null),
    current,
    /** Called with the theme each time another one is put on. Gives back a function that ends it. */
    on: (heard: (theme: Record<string, unknown> | null) => void) => {
      let last = worn();
      return store.subscribe(() => {
        const t = worn();
        if (t !== last) heard(((last = t), current()));
      });
    },
  });
}
export type ThemeApi = ReturnType<typeof makeThemeApi>;

declare global {
  interface Window {
    stormcentral?: { theme?: ThemeApi };
  }
}

export function offerThemeApi(store: Parameters<typeof makeThemeApi>[0]) {
  window.stormcentral = { ...window.stormcentral, theme: makeThemeApi(store) };
}
