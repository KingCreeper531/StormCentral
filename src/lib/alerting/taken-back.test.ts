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

/** Android: takesNothingDownByAListThatIsntGood in WarningRulesTest.java. */
describe("a notification stays, though its warning isn't on the list,", () => {
  const { messages, checks } = list.stories.find((s) => s.name.includes("ten and a half hours before its end"))! as unknown as { messages: { last: Props }; checks: Check[] };
  const start = Date.parse(checks[1]!.at);
  /** What each look gets: how many minutes after the first one, the list's own time likewise, whether it has the warning, and where the place is. */
  type Look = { after: number; list?: number; has?: true; fails?: true; lat?: number };
  const stays = async (looks: Look[]) => {
    const kv = new Map<string, string>();
    let shows = false;
    for (const { after, list: changed = after, has, fails, lat = HOME.lat } of [{ after: 0, has: true } as Look, ...looks]) {
      const now = start + after * 60_000;
      await checkWarnings({ ...CFG, places: [{ ...HOME, lat }] }, {
        now: () => now,
        listAt: () => start + changed * 60_000,
        fetchAlerts: async () => {
          if (fails) throw new Error("offline");
          return has ? normalizeAlerts([{ geometry: null, properties: messages.last }], now) : [];
        },
        kvGet: (k: string) => kv.get(k) ?? null,
        kvSet: (k: string, v: string) => void kv.set(k, v),
        notify: async () => (shows = true),
        replace: async (_id: number, n: unknown) => void (n || (shows = false)),
      } as unknown as EngineIO);
    }
    return shows;
  };

  it.each<[string, Look[]]>([
    ["when no list came", [{ after: 1, fails: true }, { after: 2, fails: true }, { after: 30, fails: true }]],
    ["when the lists were cut short", [{ after: 1, list: NaN }, { after: 2, list: NaN }, { after: 30, list: NaN }]],
    ["when only one good list lacks it", [{ after: 1 }, { after: 2, fails: true }, { after: 3, list: NaN }]],
    ["when the same list came twice", [{ after: 1 }, { after: 5, list: 1 }]],
    ["when the lists are from before the one that had it", [{ after: 1, list: -10 }, { after: 5, list: -5 }]],
    ["when it's back on the second list", [{ after: 1 }, { after: 2, has: true }, { after: 3 }]],
    ["when the lists are for another place", [{ after: 1, lat: 40 }, { after: 5, lat: 40 }]],
  ])("%s", async (_, looks) => expect(await stays(looks)).toBe(true));
  it("and goes by two good ones a minute apart", async () => expect(await stays([{ after: 1 }, { after: 2 }])).toBe(false));
});
