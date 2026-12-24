"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AlertRule, AlertSettings, SavedPlace } from "@/lib/alerting/types";
import { changeWithNeeds, type Need } from "@/lib/needs";
import { followOtherTabs, sharedSettings } from "./shared-storage";

/**
 * Saved places, notification settings and custom alerts. Kept apart from the
 * main app store so its persisted shape can evolve on its own. Everything is
 * local to the device; on Android it is mirrored to the background runner.
 */
export interface AlertsState {
  /** False until persisted state is restored (rehydrated from Providers). */
  hydrated: boolean;
  places: SavedPlace[];
  settings: AlertSettings;
  rules: AlertRule[];
  addPlace: (p: Omit<SavedPlace, "id">) => SavedPlace | null;
  removePlace: (id: string) => void;
  setSettings: (s: Partial<AlertSettings>) => void;
  addRule: (r: Omit<AlertRule, "id">) => void;
  updateRule: (id: string, r: Partial<AlertRule>) => void;
  removeRule: (id: string) => void;
}

export const MAX_PLACES = 10;
export const MAX_RULES = 20;

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { enabled: false, level: "warnings", watchCurrent: true };

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

const samePlace = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

/** The notifications that need a place to look at. */
const FOR_A_PLACE = ["rain", "storms", "briefing", "lightning", "spotter"] as const;

/** What the notification settings need (lib/needs): Notify me, and something to watch. */
export function alertNeeds({ places, rules }: { places: readonly SavedPlace[]; rules: readonly AlertRule[] }): Need<AlertSettings>[] {
  const notify = (id: "activity" | (typeof FOR_A_PLACE)[number]): Need<AlertSettings> => ({
    id,
    isOn: (s) => !!s[id]?.enabled,
    isMet: (s) => s.enabled,
    turnOn: { enabled: true },
    stays: true,
  });
  const hasPlace = (s: AlertSettings) => s.watchCurrent || places.length > 0;
  const watch = { turnOn: { watchCurrent: true }, stays: true } as const;
  return [
    ...FOR_A_PLACE.map((id): Need<AlertSettings> => ({ id: `${id}-place`, isOn: (s) => !!s[id]?.enabled, isMet: hasPlace, ...watch })),
    ...[...FOR_A_PLACE, "activity" as const].map(notify),
    // A custom alert brings its own place.
    { id: "notify", isOn: (s) => s.enabled, isMet: (s) => hasPlace(s) || (s.custom !== false && rules.some((r) => r.enabled)), ...watch },
  ];
}

/** Custom alerts, changed; one just switched on turns on what it needs to be sent. */
function withRules(s: AlertsState, rules: AlertRule[], switchedOn: boolean): Partial<AlertsState> {
  return switchedOn ? { rules, settings: changeWithNeeds(s.settings, { custom: true, enabled: true }, alertNeeds({ places: s.places, rules })).settings } : { rules };
}

export const ALERTS_STORE_KEY = "stormcentral:alerts:v1";

export const useAlertsStore = create<AlertsState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      places: [],
      settings: DEFAULT_ALERT_SETTINGS,
      rules: [],
      addPlace: (p) => {
        const { places } = get();
        const existing = places.find((q) => samePlace(q, p));
        if (existing) return existing;
        if (places.length >= MAX_PLACES) return null;
        const place: SavedPlace = { id: newId(), name: p.name.slice(0, 80), lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 };
        set({ places: [...places, place] });
        return place;
      },
      // Rules for a removed place go with it.
      removePlace: (id) => set((s) => ({ places: s.places.filter((p) => p.id !== id), rules: s.rules.filter((r) => r.placeId !== id) })),
      setSettings: (patch) => set((s) => ({ settings: changeWithNeeds(s.settings, patch, alertNeeds(s)).settings })),
      addRule: (r) => set((s) => (s.rules.length >= MAX_RULES ? s : withRules(s, [...s.rules, { ...r, id: newId() }], r.enabled))),
      updateRule: (id, patch) => set((s) => withRules(s, s.rules.map((r) => (r.id === id ? { ...r, ...patch, id } : r)), patch.enabled === true)),
      removeRule: (id) => set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })),
    }),
    sharedSettings({
      name: ALERTS_STORE_KEY,
      version: 1,
      // Rehydrated from a client effect (Providers) so SSR markup and first render match.
      skipHydration: true,
      partialize: (s) => ({ places: s.places, settings: s.settings, rules: s.rules }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AlertsState>;
        return {
          ...current,
          places: Array.isArray(p.places) ? p.places : current.places,
          rules: Array.isArray(p.rules) ? p.rules : current.rules,
          settings: { ...current.settings, ...p.settings },
        };
      },
      onRehydrateStorage: () => () => useAlertsStore.setState({ hydrated: true }),
    }),
  ),
);

// One tab does the checking for all of them (components/alerts/alert-watcher), by the settings as they are now.
followOtherTabs(useAlertsStore, ["places", "settings", "rules"]);
