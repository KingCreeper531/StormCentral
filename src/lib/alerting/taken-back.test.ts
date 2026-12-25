import { describe, expect, it } from "vitest";
import "../i18n/all";
import { normalizeAlerts, type RawAlertFeature } from "../alerts";
import { UNIT_PRESETS } from "../weather/units";
import { checkWarnings, type EngineIO } from "./engine";
import list from "./taken-back-checks.json";
import type { WatchConfig } from "./types";

type Props = RawAlertFeature["properties"];
const HOME = { id: "home", name: "Home", lat: 41.76, lon: -72.67 };
const CFG = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;

type Check = { at: string; list?: string; slow?: number; listed: string[]; showing: string[] };

// Android: showsNoWarningThatWasTakenBack in WarningRulesTest.java.
describe("notifications that still show", () => {
  it.each(list.stories)("$name", async ({ messages, checks }) => {
    const kv = new Map<string, string>();
    /** On the screen, by id: the name in its title. */
    const screen = new Map<number, string>();
    let told = 0;
    for (const { at, list: ownTime = at, slow = 0, listed, showing } of checks as Check[]) {
      for (const later of [0, 60_000]) {
        const now = Date.parse(at) + later - slow * 60_000;
        const alerts = normalizeAlerts(listed.map((m) => ({ geometry: null, properties: (messages as unknown as Record<string, Props>)[m]! })), now);
        const io = {
          now: () => now,
          listAt: () => Date.parse(ownTime) + later,
          fetchAlerts: async () => alerts,
          kvGet: (k: string) => kv.get(k) ?? null,
          kvSet: (k: string, v: string) => void kv.set(k, v),
          notify: async (n: { id: number; title: string }) => (told++, screen.set(n.id, n.title), true),
          replace: async (id: number, n: unknown) => void (n || screen.delete(id)),
        } as unknown as EngineIO;
        await checkWarnings(CFG, io);
      }
      const names = Object.fromEntries(Object.values(messages).map((m) => [/\.(\w{4}\.\w\w\.\w\.\d{4})\./.exec(m.parameters.VTEC[0]!)![1], m.event]));
      expect([...screen.values()].sort(), at).toEqual(showing.map((event) => `${names[event]}: Home`).sort());
    }
    // No more sounds than warnings.
    expect(told).toBe(new Set(checks.flatMap((c) => c.showing)).size);
  });
});
