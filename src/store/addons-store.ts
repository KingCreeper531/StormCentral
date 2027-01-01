"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { LOOK_KEY } from "@/lib/addons/look-key";
import { AddonError, parseAddon, themeLook, type Addon, type PluginAddon, type ThemeAddon } from "@/lib/addons/manifest";
import { changeWithNeeds, type Need } from "@/lib/needs";
import { ADDONS } from "./late";
import { arrived } from "./late-store";
import { sharedSettings } from "./shared-storage";

export interface InstalledPlugin extends PluginAddon {
  enabled: boolean;
  /** Multiplies each layer's own opacity. */
  opacity: number;
  /** Layer ids switched off: each plugin's layers can be picked separately. */
  hidden: string[];
}

/**
 * Themes and plugins installed from GitHub. Local to the device, like the
 * rest of the settings. The theme boot script reads this key directly
 * (`stormcentral:addons:v1`), so keep `themes` and `activeTheme` at the top.
 */
export interface AddonsState {
  hydrated: boolean;
  themes: ThemeAddon[];
  activeTheme: string | null;
  /** A theme someone is making (Settings → Add-ons, or lib/addons/theme-api): worn until the page is loaded again, and never saved. */
  trial: ThemeAddon | null;
  plugins: InstalledPlugin[];
  setTrial: (t: ThemeAddon | null) => void;
  /** Add or update (same source URL) an add-on. A new theme is switched on. Throws AddonError when there's no room for it. */
  install: (a: Addon) => void;
  remove: (id: string) => void;
  setActiveTheme: (id: string | null) => void;
  setPlugin: (id: string, patch: Partial<Pick<InstalledPlugin, "enabled" | "opacity">>) => void;
  setLayerVisible: (id: string, layerId: string, visible: boolean) => void;
}

export const MAX_ADDONS = 20;
/**
 * All themes together, in characters. They travel between devices in one parcel with saved places and custom alerts
 * (lib/sync/settings MAX_SETTINGS_CHARS), and a parcel that's too big isn't sent at all: no theme may keep those back.
 */
export const MAX_THEMES_CHARS = 48 * 1024;
export const ADDONS_STORAGE_KEY = ADDONS.name;

/** Re-validate stored add-ons: storage may hold an older or hand-edited shape. */
function revalidate<T extends Addon>(list: unknown, type: T["type"]): T[] {
  if (!Array.isArray(list)) return [];
  const out: T[] = [];
  for (const raw of list.slice(0, MAX_ADDONS)) {
    try {
      const r = raw as Addon & Record<string, unknown>;
      // Stored add-ons are already in parsed form; map them back to manifest shape.
      const manifest = r.type === "plugin" ? { ...r, layers: r.layers.map((l) => ({ ...l, type: l.kind })) } : r;
      const a = parseAddon(manifest, { id: String(r.id), homepage: typeof r.homepage === "string" ? r.homepage : null });
      if (a.type === type) out.push({ ...(raw as object), ...a } as T);
    } catch {
      /* dropped */
    }
  }
  return out;
}

/** A plugin with what the person chose for it, as far as its layers still have that. */
function installed(pl: PluginAddon, stored: Partial<InstalledPlugin>): InstalledPlugin {
  const ids = new Set(pl.layers.map((l) => l.id));
  const hidden = Array.isArray(stored.hidden) ? stored.hidden.filter((h): h is string => typeof h === "string" && ids.has(h)) : [];
  const nothing = pl.layers.every((l) => hidden.includes(l.id));
  return { ...pl, enabled: stored.enabled !== false && !nothing, opacity: typeof stored.opacity === "number" ? Math.min(1, Math.max(0.1, stored.opacity)) : 1, hidden };
}

/** Plugins made for Storm Central that the app has in a newer version get that. Their code comes only for whoever has plugins; without it they stay as they are. */
export async function updateBundled(): Promise<void> {
  if (!useAddonsStore.getState().plugins.length) return;
  const { withBundled } = await import("@/lib/addons/featured-plugins");
  const { plugins } = useAddonsStore.getState();
  const next = plugins.map((p) => {
    const pl = withBundled(p);
    return pl === p ? p : installed(pl, p);
  });
  if (next.some((p, k) => p !== plugins[k])) useAddonsStore.setState({ plugins: next });
}

/** The layers a plugin shows when it's first added: the ones its author chose, or its first. */
function shownAtFirst(layers: PluginAddon["layers"]): string[] {
  const hidden = layers.filter((l) => !l.visible).map((l) => l.id);
  return hidden.length < layers.length ? hidden : hidden.slice(1);
}
/** Fainter than this, a layer can't be made out on the map. */
const SEEN_FROM = 0.3;

/** Every one of its layers is off, so the plugin is too. */
export const nothingChosen = (p: InstalledPlugin) => p.layers.every((l) => p.hidden.includes(l.id));

/** A plugin on the maps shows something (lib/needs.ts): switched on with nothing chosen, or too faint to see, it gets that too. */
const pluginNeeds = (p: InstalledPlugin): Need<InstalledPlugin>[] => [
  { id: "layers", isOn: (x) => x.enabled, isMet: (x) => !nothingChosen(x), turnOn: { hidden: shownAtFirst(p.layers) }, stays: true },
  { id: "opacity", isOn: (x) => x.enabled, isMet: (x) => x.opacity >= SEEN_FROM, turnOn: { opacity: SEEN_FROM }, stays: true },
];
const changePlugin = (p: InstalledPlugin, patch: Partial<InstalledPlugin>): InstalledPlugin => {
  const next = changeWithNeeds(p, patch, pluginNeeds(p)).settings;
  // The last layer taken off takes the plugin off: no switch says on while the maps show nothing of it.
  return next.enabled && nothingChosen(next) ? { ...next, enabled: false } : next;
};

export const useAddonsStore = create<AddonsState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      themes: [],
      activeTheme: null,
      trial: null,
      plugins: [],
      setTrial: (trial) => set({ trial }),
      install: (a) => {
        if (a.type === "theme") {
          const themes = [...get().themes.filter((t) => t.id !== a.id), a].slice(-MAX_ADDONS);
          // A theme of plain colours always fits.
          if (JSON.stringify(a).length > 2048 && JSON.stringify(themes).length > MAX_THEMES_CHARS) throw new AddonError("Your themes are too big together. Remove one under Your themes first.");
          set({ themes, activeTheme: a.id, trial: null });
        } else {
          const prev = get().plugins.find((p) => p.id === a.id);
          const rest = get().plugins.filter((p) => p.id !== a.id);
          const ids = new Set(a.layers.map((l) => l.id));
          const hidden = prev ? prev.hidden.filter((h) => ids.has(h)) : shownAtFirst(a.layers);
          set({ plugins: [...rest, { ...a, enabled: prev?.enabled ?? true, opacity: prev?.opacity ?? 1, hidden }].slice(-MAX_ADDONS) });
        }
      },
      remove: (id) =>
        set((s) => ({
          themes: s.themes.filter((t) => t.id !== id),
          plugins: s.plugins.filter((p) => p.id !== id),
          activeTheme: s.activeTheme === id ? null : s.activeTheme,
        })),
      setActiveTheme: (id) => set((s) => ({ activeTheme: id && s.themes.some((t) => t.id === id) ? id : null, trial: null })),
      setPlugin: (id, patch) => set((s) => ({ plugins: s.plugins.map((p) => (p.id === id ? changePlugin(p, patch) : p)) })),
      setLayerVisible: (id, layerId, visible) =>
        set((s) => ({
          plugins: s.plugins.map((p) =>
            p.id !== id
              ? p
              : changePlugin(p, {
                  hidden: visible ? p.hidden.filter((h) => h !== layerId) : [...new Set([...p.hidden, layerId])],
                  // It went off with its last layer, so the next one chosen brings it back.
                  ...(visible && nothingChosen(p) && { enabled: true }),
                }),
          ),
        })),
    }),
    sharedSettings({
      name: ADDONS_STORAGE_KEY,
      version: 1,
      skipHydration: true,
      partialize: (s) => ({ themes: s.themes, activeTheme: s.activeTheme, plugins: s.plugins }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AddonsState>;
        const themes = revalidate<ThemeAddon>(p.themes, "theme");
        const plugins = revalidate<PluginAddon>(p.plugins, "plugin").map((saved) => installed(saved, saved as Partial<InstalledPlugin>));
        const activeTheme = typeof p.activeTheme === "string" && themes.some((t) => t.id === p.activeTheme) ? p.activeTheme : null;
        return { ...current, themes, plugins, activeTheme };
      },
      onRehydrateStorage: () => () => {
        // The way out of a theme that can't be lived with: the app opened with "?theme=off".
        const off = typeof location !== "undefined" && new URLSearchParams(location.search).get("theme") === "off";
        useAddonsStore.setState({ hydrated: true, ...(off && { activeTheme: null }) });
        void updateBundled().catch(() => {});
      },
    }),
  ),
);

/** The custom theme in use, if any: the one being made comes first. */
export const selectActiveTheme = (s: AddonsState): ThemeAddon | null => s.trial ?? savedTheme(s);
const savedTheme = (s: AddonsState): ThemeAddon | null => (s.activeTheme ? (s.themes.find((t) => t.id === s.activeTheme) ?? null) : null);

/** What the page takes from here for its colors (app/providers). */
const parts = { store: useAddonsStore, selectActiveTheme, themeLook };
export type AddonsParts = typeof parts;
arrived(ADDONS.name, useAddonsStore, parts);

/** Gradients and the like of the saved theme, ready for the next first paint (lib/theme-boot). Without any there's nothing to keep. */
function keepLook(t: ThemeAddon | null) {
  try {
    const only = (theme: "light" | "dark") => {
      const { vars, parts } = themeLook(t!, theme);
      return { parts, vars: Object.fromEntries(Object.entries(vars).filter(([n]) => n.startsWith("--t-"))) };
    };
    const looks = t && { light: only("light"), dark: only("dark") };
    if (looks && (looks.light.parts || looks.dark.parts)) localStorage.setItem(LOOK_KEY, JSON.stringify({ [t.id]: looks }));
    else localStorage.removeItem(LOOK_KEY);
  } catch {
    /* a full or closed storage: the looks come a moment after the colours */
  }
}
if (typeof window !== "undefined") {
  let kept: ThemeAddon | null | undefined;
  let css: string | undefined;
  const look = (s: AddonsState) => {
    const t = savedTheme(s);
    if (s.hydrated && t !== kept) keepLook((kept = t));
    const next = selectActiveTheme(s)?.css;
    if (next === css) return;
    css = next;
    // The newest when it's there, whichever was asked for first.
    void import("@/lib/addons/own-css").then((m) => m.wearCss(css), () => {});
  };
  look(useAddonsStore.getState());
  useAddonsStore.subscribe(look);
  // For scripts, a moment after the page.
  setTimeout(() => void import("@/lib/addons/theme-api").then((m) => m.offerThemeApi(useAddonsStore), () => {}), 1000);
}
