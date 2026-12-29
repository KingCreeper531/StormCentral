import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { WeatherAlert } from "../api/types";
import { registrationOf } from "../push/registration";
import { isSameSpot } from "../same-spot";
import { smallSquareAt } from "../server/push/squares";
import { checkWarnings, type EngineIO } from "./engine";
import * as myPlace from "./my-place";
import type { Mine, MyPlace } from "./my-place";
import type { AlertRule, AlertSettings as Settings, SavedPlace } from "./types";
import { homePlace, watchedPlaces } from "./watch";

// A phone on the place's own time, as most are.
vi.hoisted(() => void (process.env.TZ = "America/New_York"));

/** The notification settings and what this device keeps beside them (store/my-place-store). */
type AlertSettings = Settings & Mine;
const split = <T extends { settings: AlertSettings }>({ settings: { home, follow, ...settings }, ...more }: T) => ({ ...more, settings, mine: { home, follow } });
const placesFor = (w: Omit<myPlace.Watched, "mine" | "settings"> & { settings: AlertSettings }) => myPlace.placesFor(split(w));
const settled = (w: { settings: AlertSettings; shown: Shown; example: boolean }, now: number, asked?: boolean) => myPlace.settled(split(w), now, asked);

type Shown = { name: string; lat: number; lon: number; country?: string; source: string };
const BOSTON: Shown = { name: "Boston, MA", lat: 42.3589, lon: -71.0601, country: "US", source: "search" };
const PEORIA: Shown = { name: "Peoria, IL", lat: 40.6938, lon: -89.5894, country: "US", source: "search" };
const MOORE: Shown = { name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US", source: "search" };
const EXAMPLE: Shown = { name: "Norman, OK", lat: 35.2226, lon: -97.4395, source: "default" };
const save = (p: Shown, id = p.name): SavedPlace => ({ id, name: p.name, lat: p.lat, lon: p.lon, country: p.country });
const TEN = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, name: `Town ${i}`, lat: 30 + i, lon: -90, country: "US" }));
const AT = Date.parse("2026-12-29T12:00:00Z");
const mine = (p: Shown): MyPlace => ({ ...p, at: AT });
const ON: AlertSettings = { enabled: true, level: "warnings", watchCurrent: true };
const names = (settings: AlertSettings, places: SavedPlace[]) => watchedPlaces({ settings, places }).map((p) => p.name);

/** As it was up to app 0.10 (useWatchConfig): the town on the screen, and the saved ones. */
function before(settings: AlertSettings, shown: Shown, saved: SavedPlace[], exampleWatched = false) {
  const uses = (shown.source !== "default" || exampleWatched) && settings.watchCurrent;
  return watchedPlaces({ settings, places: [...(uses ? [{ ...save(shown), id: "current" }] : []), ...saved] });
}
/** The update, as components/alerts/notify-me `adoptPlace` and `keepMyPlace` do it. */
function update(settings: AlertSettings, began: Shown): AlertSettings {
  if (!settings.enabled || !settings.watchCurrent) return settings;
  return { ...settings, follow: true, ...(["search", "gps"].includes(began.source) && { home: mine(began) }) };
}
const after = (settings: AlertSettings, shown: Shown, saved: SavedPlace[], exampleWatched = false) =>
  watchedPlaces({ settings, places: placesFor({ shown, example: shown.source === "default", exampleWatched, settings, saved, rules: [] }).places });

describe("the update takes no place from anybody", () => {
  const cases = [true, false].flatMap((enabled) =>
    [true, false].flatMap((watchCurrent) =>
      ([["none saved", []], ["this town saved", [save(BOSTON)]], ["another saved", [save(MOORE)]], ["ten saved", TEN]] as [string, SavedPlace[]][]).flatMap(([which, saved]) =>
        ([BOSTON, { ...BOSTON, name: "My location", country: undefined, source: "gps" }, { ...BOSTON, source: "url" }, EXAMPLE] as Shown[]).flatMap((began) => [true, false].filter((w) => !w || began === EXAMPLE).map((exampleWatched) => ({ enabled, watchCurrent, which, saved, began, exampleWatched }))),
      ),
    ),
  );
  it.each(cases)("notify $enabled, watched $watchCurrent, $which, $began.source, example watched $exampleWatched", ({ enabled, watchCurrent, saved, began, exampleWatched }) => {
    const was: AlertSettings = { ...ON, enabled, watchCurrent };
    const now = update(was, began);
    // Right after it, and at every town somebody looks at from then on (which ends the example's).
    for (const shown of [began, PEORIA, MOORE, BOSTON]) {
      const [old, anew] = [before(was, shown, saved, exampleWatched && shown === began), after(now, shown, saved, exampleWatched && shown === began)];
      if (!enabled) continue;
      for (const p of old) expect(anew.some((q) => isSameSpot(p, q)), `${p.name} with ${shown.name} on the screen`).toBe(true);
      // And the town they had stays, which is what this is for.
      if (watchCurrent && now.home) expect(anew.some((q) => isSameSpot(began, q))).toBe(true);
      // Nothing twice, and no more than our server takes.
      expect(anew.filter((p, i) => anew.findIndex((q) => isSameSpot(p, q)) !== i)).toEqual([]);
      expect(new Set(anew.map((p) => smallSquareAt(p.lat, p.lon))).size).toBeLessThanOrEqual(20);
      // The briefing and rain go by one's own.
      if (watchCurrent && now.home) expect(isSameSpot(homePlace({ settings: now, places: placesFor({ shown, example: false, exampleWatched: false, settings: now, saved, rules: [] }).places })!, began)).toBe(true);
    }
  });

  it("an app from before reads the list as it always did, and warns for both", () => {
    const settings = update(ON, BOSTON);
    const { places } = placesFor({ shown: PEORIA, example: false, exampleWatched: false, settings, saved: [save(MOORE)], rules: [] });
    // AlertsWorker.watched in 0.10.0: "current" when that's asked for, and all others.
    expect(places.map((p) => p.id)).toEqual(["current", "Moore, OK", "looking"]);
    expect(names({ ...ON }, places)).toEqual(["Boston, MA", "Moore, OK", "Peoria, IL"]);
  });
});

describe("whoever turns warnings on from now on", () => {
  const settings: AlertSettings = { ...ON, follow: false, home: settled({ settings: { ...ON, follow: false }, shown: BOSTON, example: false }, AT)! };
  it("is warned for that town, wherever they look, and for the saved ones", () => {
    for (const shown of [BOSTON, PEORIA, { ...PEORIA, source: "url" }]) expect(after(settings, shown, [save(MOORE)]).map((p) => p.name)).toEqual(["Boston, MA", "Moore, OK"]);
  });
  it("has a place as soon as there's one: the first town chosen, not the example", () => {
    const on: AlertSettings = { ...ON, follow: false };
    expect(settled({ settings: on, shown: EXAMPLE, example: true }, AT)).toBeNull();
    expect(settled({ settings: on, shown: BOSTON, example: false }, AT)).toMatchObject({ name: "Boston, MA", at: AT });
    expect(settled({ settings: { ...on, home: mine(BOSTON) }, shown: PEORIA, example: false }, AT)).toBeNull();
    expect(settled({ settings: { ...on, enabled: false }, shown: BOSTON, example: false }, AT)).toBeNull();
  });
  it("a link's town only when they turn warnings on with it on the screen, not by itself", () => {
    const link = { ...PEORIA, source: "url" };
    const on: AlertSettings = { ...ON, follow: false };
    expect(settled({ settings: on, shown: link, example: false }, AT)).toBeNull();
    // Until they choose one, the screen is watched, and then the one they chose.
    expect(after(on, link, []).map((p) => p.name)).toEqual(["Peoria, IL"]);
    expect(settled({ settings: on, shown: BOSTON, example: false }, AT)).toMatchObject({ name: "Boston, MA" });
    expect(settled({ settings: on, shown: link, example: false }, AT, true)).toMatchObject({ name: "Peoria, IL" });
  });
  it("on the way the phone's own place goes along, a town doesn't", () => {
    const here = { ...BOSTON, name: "My location", source: "gps" };
    const on: AlertSettings = { ...ON, follow: false, home: mine(here) };
    expect(settled({ settings: on, shown: { ...here, lat: 42.5 }, example: false }, AT + 1)).toMatchObject({ lat: 42.5, at: AT + 1 });
    expect(settled({ settings: on, shown: here, example: false }, AT + 1)).toBeNull();
    expect(settled({ settings: on, shown: PEORIA, example: false }, AT + 1)).toBeNull();
    expect(settled({ settings: { ...on, home: mine(BOSTON) }, shown: here, example: false }, AT + 1)).toBeNull();
  });
});

describe("custom alerts", () => {
  const rule = (more: Partial<AlertRule>): AlertRule => ({ id: "r", placeId: "current", metric: "gust", op: "above", value: 20, hours: 24, enabled: true, ...more });
  const at = (settings: AlertSettings, shown: Shown, r: AlertRule, saved: SavedPlace[] = []) => {
    const got = placesFor({ shown, example: false, exampleWatched: false, settings, saved, rules: [r] });
    return got.places.find((p) => p.id === got.rules[0]!.placeId)?.name;
  };
  it("from before go by the town on the screen, new ones by one's own", () => {
    const settings = update(ON, BOSTON);
    expect(at(settings, PEORIA, rule({}))).toBe("Peoria, IL");
    expect(at(settings, PEORIA, rule({}), [save(PEORIA, "p")])).toBe("Peoria, IL");
    expect(at(settings, BOSTON, rule({}))).toBe("Boston, MA");
    expect(at(settings, PEORIA, rule({ fixed: true }))).toBe("Boston, MA");
    expect(at({ ...ON, watchCurrent: false }, PEORIA, rule({}))).toBe("Peoria, IL");
    expect(at({ ...ON, watchCurrent: false, home: mine(BOSTON) }, PEORIA, rule({ fixed: true }))).toBe("Boston, MA");
  });
  it("one from before and a new one, with one's own not warned for: each by its place, and none is warned for", () => {
    const settings: AlertSettings = { ...ON, watchCurrent: false, home: mine(BOSTON) };
    const got = placesFor({ shown: PEORIA, example: false, exampleWatched: false, settings, saved: [], rules: [rule({}), rule({ id: "n", fixed: true })] });
    expect(got.rules.map((r) => got.places.find((p) => p.id === r.placeId)?.name)).toEqual(["Peoria, IL", "Boston, MA"]);
    expect(names(settings, got.places)).toEqual([]);
    expect(homePlace({ settings, places: got.places })).toBeNull();
  });
  it("don't have a place warned for that isn't", () => {
    const { places } = placesFor({ shown: PEORIA, example: false, exampleWatched: false, settings: { ...ON, watchCurrent: false }, saved: [], rules: [rule({})] });
    expect(names({ ...ON, watchCurrent: false }, places)).toEqual([]);
  });
});

describe("a warning is told once at each place, whatever a town is called in the list", () => {
  const flood = { id: "f", event: "Flash Flood Warning", headline: "", severity: "Severe", sent: "2026-12-29T11:50:00Z", expires: "2026-12-29T18:00:00Z", ends: null, onset: null, areaDesc: "", description: "", instruction: null, hazards: {}, tags: [], rank: 70, geometry: null, vtec: "/O.NEW.KBOX.FF.W.0062.261229T1150Z-261229T1800Z/" } as unknown as WeatherAlert;
  /** The page's check and its notes; the service worker and Android go by the same rules (tell.test.ts, WarningRulesTest.java). */
  function device(at: Shown[]) {
    const kv = new Map<string, string>();
    let now = AT;
    let sounds: string[] = [];
    const screen = new Set<number>();
    const io = {
      now: () => now,
      listAt: () => now,
      fetchAlerts: async (lat: number, lon: number) => (at.some((p) => isSameSpot(p, { lat, lon })) ? [flood] : []),
      kvGet: (k: string) => kv.get(k) ?? null,
      kvSet: (k: string, v: string) => void kv.set(k, v),
      notify: (n) => void (sounds.push(n.title), screen.add(n.id)),
      replace: (id, n) => void (n || screen.delete(id)),
    } as Partial<EngineIO> as EngineIO;
    return async (settings: AlertSettings, shown: Shown, saved: SavedPlace[] = []) => {
      now += 120_000;
      sounds = [];
      await checkWarnings({ settings, ...placesFor({ shown, example: false, exampleWatched: false, settings, saved, rules: [] }), units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "" } }, io);
      return [sounds, screen.size];
    };
  }
  const change = (settings: AlertSettings, to: Shown): AlertSettings => ({ ...settings, home: mine(to) });

  it("the update, a look elsewhere and back", async () => {
    const check = device([BOSTON]);
    // Before it: the town on the screen, under the old id.
    expect(await check({ ...ON }, BOSTON)).toEqual([["Flash Flood Warning: Boston, MA"], 1]);
    const settings = update(ON, BOSTON);
    for (const shown of [BOSTON, PEORIA, BOSTON, MOORE]) expect(await check(settings, shown)).toEqual([[], 1]);
  });
  it("a town looked at doesn't ring for what one's own was told, nor the next one; saved, it's told for itself", async () => {
    const check = device([BOSTON, PEORIA, MOORE]);
    const settings = update(ON, BOSTON);
    // Both in it at once: one's own says it.
    expect(await check(settings, PEORIA)).toEqual([["Flash Flood Warning: Boston, MA"], 1]);
    for (const shown of [PEORIA, MOORE, BOSTON, PEORIA]) expect(await check(settings, shown)).toEqual([[], 1]);
    expect(await check(settings, PEORIA, [save(PEORIA)])).toEqual([["Flash Flood Warning: Peoria, IL"], 2]);
    expect(await check(settings, PEORIA, [save(PEORIA)])).toEqual([[], 2]);
    // Changed to, it's as it always was: what one's own was told goes along.
    expect((await check(change(settings, MOORE), BOSTON, [save(PEORIA)]))[0]).toEqual([]);
  });
  it("one's own rings when the warning comes to it, though a town looked at was told; they change roles, and both stay on the screen", async () => {
    const at = [PEORIA];
    const check = device(at);
    const settings = update(ON, BOSTON);
    expect(await check(settings, PEORIA)).toEqual([["Flash Flood Warning: Peoria, IL"], 1]);
    at.push(BOSTON);
    expect(await check(settings, PEORIA)).toEqual([["Flash Flood Warning: Boston, MA"], 2]);
    expect(await check(settings, PEORIA, [save(PEORIA)])).toEqual([[], 2]);
    expect(await check(change(settings, PEORIA), BOSTON)).toEqual([[], 2]);
    expect(await check(change(settings, PEORIA), BOSTON, [save(BOSTON)])).toEqual([[], 2]);
    expect(await check(change(settings, BOSTON), PEORIA)).toEqual([[], 2]);
  });
  it("rings again at the town on the screen when it has become worse", async () => {
    const check = device([PEORIA]);
    const settings = update(ON, BOSTON);
    expect((await check(settings, PEORIA))[0]).toHaveLength(1);
    flood.tags = ["FLASH FLOOD EMERGENCY"];
    flood.headline = "FLASH FLOOD EMERGENCY for Peoria";
    try {
      expect((await check(settings, PEORIA))[0]).toHaveLength(1);
      expect((await check(settings, PEORIA))[0]).toHaveLength(0);
    } finally {
      flood.tags = [];
      flood.headline = "";
    }
  });
  it("a town that was told while somebody looked at it isn't told again when they come back", async () => {
    const check = device([PEORIA]);
    const settings = update(ON, BOSTON);
    expect(await check(settings, PEORIA)).toEqual([["Flash Flood Warning: Peoria, IL"], 1]);
    await check(settings, MOORE);
    expect(await check(settings, PEORIA)).toEqual([[], 1]);
  });
  it("a drive through one warning, with one's own elsewhere, is told of it at the start, as before", async () => {
    const drive = Array.from({ length: 10 }, (_, i) => ({ name: "My location", lat: 35 + i * 0.25, lon: -97.44, source: "gps" }));
    const check = device(drive);
    const sounds: unknown[] = [];
    for (const shown of drive) sounds.push(...((await check(update(ON, BOSTON), shown))[0] as string[]));
    expect(sounds).toEqual(["Flash Flood Warning: My location"]);
  });
  it("two spots a few hundred feet apart are one", async () => {
    const near = { ...BOSTON, lat: BOSTON.lat + 0.0012, country: undefined, source: "gps" };
    const check = device([BOSTON]);
    expect(await check(update(ON, BOSTON), near)).toEqual([["Flash Flood Warning: Boston, MA"], 1]);
    expect(await check(update(ON, BOSTON), near, [save(BOSTON)])).toEqual([[], 1]);
  });
});

it("our server is told the squares of all of them", () => {
  const settings = update(ON, BOSTON);
  const squares = (shown: Shown, saved: SavedPlace[] = []) => (JSON.parse(registrationOf({ settings, units: { temp: "F", wind: "mph" }, places: placesFor({ shown, example: false, exampleWatched: false, settings, saved, rules: [] }).places }, { endpoint: "https://push.test", keys: { p256dh: "a", auth: "b" } })!) as { squares: string[] }).squares;
  const of = (p: Shown) => smallSquareAt(p.lat, p.lon);
  expect(squares(PEORIA).sort()).toEqual([of(BOSTON), of(PEORIA)].sort());
  expect(squares(PEORIA, TEN)).toHaveLength(12);
  expect(squares(BOSTON)).toEqual([of(BOSTON)]);
});
