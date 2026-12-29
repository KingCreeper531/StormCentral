import { describe, expect, it } from "vitest";
import "../i18n/all";
import { normalizeAlerts, type RawAlertFeature } from "../alerts";
import { UNIT_PRESETS } from "../weather/units";
import { checkWarnings, type EngineIO } from "./engine";
import list from "./quiet-floods-checks.json";
import type { WatchConfig } from "./types";

const HOME = { id: "home", name: "Home", lat: 29.8, lon: -95.6 };
const CFG = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
const START = Date.parse("2026-12-25T11:00:00Z");
const iso = (minutes: number) => new Date(START + minutes * 60_000).toISOString().replace(".000Z", "+00:00");
const AROUND = { type: "Polygon", coordinates: [[[-96, 29.5], [-95, 29.5], [-95, 30], [-96, 30], [-96, 29.5]]] };

interface Flood {
  number: string;
  where: string;
  outline: boolean;
}
const flood = (name: string, { number, where, outline }: Flood, step: string, at: number) =>
  ({
    geometry: outline ? AROUND : null,
    properties: {
      id: `${name}-${at}`, event: "Flood Warning", headline: name, sent: iso(at), effective: iso(at), expires: iso(at + 600), ends: iso(2000), messageType: "Alert", severity: "Severe", areaDesc: "Harris",
      description: step === "-" ? "Water is rising." : `* WHAT...${step === "" ? "Flooding caused by excessive rainfall is expected" : step === "?" ? "No flooding is currently forecast" : step.includes(" ") ? step : `${step} flooding is forecast`}.\n\n* WHERE...${where || "Portions of Harris County"}.`,
      parameters: { VTEC: [`/O.${at ? "CON" : "NEW"}.KHGX.${number}.000000T0000Z-261226T2020Z/`] },
    },
  }) as unknown as RawAlertFeature;

describe("floods without a sound", () => {
  it.each(list.stories)("$name", async ({ floods, looks }) => {
    const kv = new Map<string, string>();
    for (const { at, listed, rings, silent } of looks) {
      const now = START + at * 60_000 + 1000;
      const alerts = normalizeAlerts(Object.entries(listed).map(([name, step]) => flood(name, (floods as unknown as Record<string, Flood>)[name]!, step as string, at)), now);
      const told: Record<"rings" | "silent", string[]> = { rings: [], silent: [] };
      await checkWarnings(CFG, {
        now: () => now,
        listAt: () => now,
        fetchAlerts: async () => alerts,
        kvGet: (k: string) => kv.get(k) ?? null,
        kvSet: (k: string, v: string) => void kv.set(k, v),
        notify: async (n: { body: string; silent?: boolean }) => (told[n.silent ? "silent" : "rings"].push(nameOf(n.body, floods as unknown as Record<string, Flood>, listed)), true),
        replace: async () => {},
      } as unknown as EngineIO);
      expect({ rings: told.rings.sort(), silent: told.silent.sort() }, `after ${at} minutes`).toEqual({ rings: [...rings].sort(), silent: [...silent].sort() });
    }
  });
});

/** Which one a notification is about: by its river, or the name in its headline. */
const nameOf = (body: string, floods: Record<string, Flood>, listed: object) => Object.keys(listed).find((name) => (floods[name]!.where ? body.includes(floods[name]!.where) : body.replace(/\. From a .*$/, "").endsWith(name))) ?? body;
