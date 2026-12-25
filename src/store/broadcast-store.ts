"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cleanLook, DEFAULT_LOOK, DEFAULT_TAGLINE, isOldLook, savedLook, type BroadcastLook } from "@/lib/broadcast/look";
import { BROADCAST_KEY, BROADCAST_VERSION } from "@/lib/broadcast/boot";
import type { RadarSettings } from "./app-store";
import { sharedSettings } from "./shared-storage";

/**
 * Broadcast mode's settings (components/broadcast): the station's name, tag
 * line, logo and colour, which graphics show, and the saved scenes a tour
 * steps through. On this device, like the other settings.
 */
export interface BroadcastScene {
  id: string;
  name: string;
  lat: number;
  lon: number;
  zoom: number;
}

export interface BroadcastParts {
  bug: boolean;
  clock: boolean;
  counts: boolean;
  /** The leading warning, or the place. */
  lower: boolean;
  ticker: boolean;
  /** Our estimate of where the storm goes, on the map. */
  path: boolean;
  /** The drawings on the map. */
  drawing: boolean;
}

/** Switches of the map's layers that are Broadcast mode's own: the radar page keeps its own ones. */
export type BroadcastSigns = Pick<RadarSettings, "showLightning" | "showCells" | "showTvs" | "showStormReports" | "showReports" | "showSites">;

/** The picture's shape: from the window's own, or always a wide or an upright one. */
export type BroadcastFormat = "auto" | "wide" | "tall";

export interface BroadcastSettings {
  name: string;
  tagline: string;
  /** A small PNG as a data: URL (shrunk on upload), or null for the app's icon. */
  logo: string | null;
  /** The station's own colour: its plate at the bottom left. */
  accent: string;
  /** Show the LIVE badge (off for recorded clips). */
  live: boolean;
  parts: BroadcastParts;
  scenes: BroadcastScene[];
  /** Seconds on each scene during a tour. */
  tourSeconds: number;
  /** How the lower third and the ticker look. */
  look: BroadcastLook;
  signs: BroadcastSigns;
  /** Open in Broadcast mode when the app starts (this device only: not synced). */
  boot: boolean;
  /** The picture's shape (this device only: not synced). */
  format: BroadcastFormat;
  /** Professional mode's panels on air instead of the radar map, while Professional mode is on (this device only: not synced). */
  proView: boolean;
}

interface BroadcastState extends BroadcastSettings {
  set: (patch: Partial<Omit<BroadcastSettings, "parts" | "scenes" | "look" | "signs">>) => void;
  setLook: (patch: Partial<BroadcastLook>) => void;
  resetLook: (keys: readonly (keyof BroadcastLook)[]) => void;
  setPart: (part: keyof BroadcastParts, on: boolean) => void;
  setSigns: (patch: Partial<BroadcastSigns>) => void;
  /** Its new id, or null when the list is full. */
  addScene: (scene: Omit<BroadcastScene, "id">) => string | null;
  removeScene: (id: string) => void;
  renameScene: (id: string, name: string) => void;
  /** Puts it at this place in the list. */
  moveScene: (id: string, to: number) => void;
}

export const MAX_SCENES = 12;
export const TOUR_SECONDS = [8, 15, 30, 60] as const;
/** The largest logo kept (a data: URL's length). */
export const MAX_LOGO_CHARS = 200_000;
/** Storm Central's own colour on air: navy, because red means a tornado warning there. */
export const DEFAULT_ACCENT = "#1d3055";
const FORMATS: readonly BroadcastFormat[] = ["auto", "wide", "tall"];
/** Saved with every station until December 2026, whether or not anyone chose them. */
const OLD_ACCENT = "#e5162b";
const OLD_TAGLINE = "Radar · Warnings";

/** The map's small signs, specks in a small video: off on air until someone switches them on there. The rotation triangle is drawn large. */
const FEW_SIGNS: BroadcastSigns = { showLightning: false, showCells: false, showTvs: true, showStormReports: false, showReports: false, showSites: false };

const DEFAULTS: BroadcastSettings = {
  name: "Storm Central",
  tagline: DEFAULT_TAGLINE,
  logo: null,
  accent: DEFAULT_ACCENT,
  live: true,
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true, path: true, drawing: true },
  scenes: [],
  tourSeconds: 15,
  look: DEFAULT_LOOK,
  signs: FEW_SIGNS,
  boot: false,
  format: "auto",
  proView: false,
};

/** Saved switches, with the defaults for those that aren't there. */
const switches = <T extends object>(defaults: T, saved: Partial<T> | undefined): T =>
  Object.fromEntries(Object.entries(defaults).map(([k, on]) => [k, typeof saved?.[k as keyof T] === "boolean" ? saved[k as keyof T] : on])) as T;
const HEX = /^#[0-9a-f]{6}$/i;
const clean = (s: unknown, max: number, fallback: string) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : fallback);
const validScene = (s: unknown): s is BroadcastScene => {
  const x = s as BroadcastScene;
  return !!x && typeof x.id === "string" && typeof x.name === "string" && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180 && x.zoom >= 0 && x.zoom <= 22;
};

/** Settings from before the picture was redrawn, saved here or synced from a device that still has them, as they're saved now: the old defaults weren't anyone's choice. */
function upgraded<T extends Partial<BroadcastSettings>>(p: T): T {
  if (!isOldLook(p.look)) return p;
  const old = { ...p, look: savedLook(p.look) };
  if (typeof p.accent === "string" && p.accent.toLowerCase() === OLD_ACCENT) old.accent = DEFAULTS.accent;
  if (clean(p.tagline, 60, "") === OLD_TAGLINE) old.tagline = DEFAULTS.tagline;
  return old;
}

export const useBroadcastStore = create<BroadcastState>()(
  persist(
    (set, get) => ({
      ...DEFAULTS,
      set: (patch) =>
        set((s) => ({
          ...patch,
          // The name, tag line and logo are one part on air: changing one brings it back.
          parts: patch.name != null || patch.tagline != null || patch.logo !== undefined ? { ...s.parts, bug: true } : s.parts,
          name: patch.name != null ? patch.name.slice(0, 40) : s.name,
          tagline: patch.tagline != null ? patch.tagline.slice(0, 60) : s.tagline,
          accent: patch.accent != null && HEX.test(patch.accent) ? patch.accent : s.accent,
          logo: patch.logo === undefined ? s.logo : patch.logo && patch.logo.length <= MAX_LOGO_CHARS && patch.logo.startsWith("data:image/png") ? patch.logo : null,
          tourSeconds: patch.tourSeconds != null && (TOUR_SECONDS as readonly number[]).includes(patch.tourSeconds) ? patch.tourSeconds : s.tourSeconds,
        })),
      setLook: (patch) => set((s) => ({ look: cleanLook(patch, s.look) })),
      resetLook: (keys) => set((s) => ({ look: { ...s.look, ...Object.fromEntries(keys.map((k) => [k, DEFAULT_LOOK[k]])) } })),
      setPart: (part, on) => set((s) => ({ parts: { ...s.parts, [part]: on } })),
      setSigns: (patch) => set((s) => ({ signs: { ...s.signs, ...patch } })),
      addScene: (scene) => {
        if (get().scenes.length >= MAX_SCENES) return null;
        const id = Math.random().toString(36).slice(2, 10);
        set((s) => ({ scenes: [...s.scenes, { ...scene, name: scene.name.slice(0, 40), id }] }));
        return id;
      },
      removeScene: (id) => set((s) => ({ scenes: s.scenes.filter((x) => x.id !== id) })),
      renameScene: (id, name) => set((s) => ({ scenes: s.scenes.map((x) => (x.id === id ? { ...x, name: name.slice(0, 40) } : x)) })),
      moveScene: (id, to) =>
        set((s) => {
          const from = s.scenes.findIndex((x) => x.id === id);
          if (from < 0 || to < 0 || to >= s.scenes.length || to === from) return {};
          const scenes = [...s.scenes];
          scenes.splice(to, 0, ...scenes.splice(from, 1));
          return { scenes };
        }),
    }),
    sharedSettings({
      name: BROADCAST_KEY,
      version: BROADCAST_VERSION,
      partialize: ({ name, tagline, logo, accent, live, parts, scenes, tourSeconds, look, signs, boot, format, proView }) => ({ name, tagline, logo, accent, live, parts, scenes, tourSeconds, look, signs, boot, format, proView }),
      upgrade: upgraded,
      merge: (persisted, current) => {
        const p = upgraded((persisted ?? {}) as Partial<BroadcastSettings>);
        return {
          ...current,
          name: clean(p.name, 40, DEFAULTS.name),
          tagline: clean(p.tagline, 60, DEFAULTS.tagline),
          logo: typeof p.logo === "string" && p.logo.startsWith("data:image/png") && p.logo.length <= MAX_LOGO_CHARS ? p.logo : null,
          accent: typeof p.accent === "string" && HEX.test(p.accent) ? p.accent.toLowerCase() : DEFAULTS.accent,
          live: p.live !== false,
          parts: switches(DEFAULTS.parts, p.parts),
          scenes: (Array.isArray(p.scenes) ? p.scenes.filter(validScene) : []).slice(0, MAX_SCENES),
          tourSeconds: (TOUR_SECONDS as readonly number[]).includes(p.tourSeconds as number) ? (p.tourSeconds as number) : DEFAULTS.tourSeconds,
          look: cleanLook(p.look),
          signs: switches(DEFAULTS.signs, p.signs),
          boot: p.boot === true,
          format: FORMATS.includes(p.format as BroadcastFormat) ? (p.format as BroadcastFormat) : DEFAULTS.format,
          proView: p.proView === true,
        };
      },
    }),
  ),
);

/** Shrink an image file to a PNG at most `size` px on its longer side, as a data: URL. */
export async function logoFromFile(file: File, size = 256): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("not-an-image");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/png");
  if (url.length > MAX_LOGO_CHARS) throw new Error("too-big");
  return url;
}
