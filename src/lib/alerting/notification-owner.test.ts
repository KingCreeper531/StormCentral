import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { WeatherAlert } from "../api/types";
import { checkWarnings, type EngineIO } from "./engine";
import type { WatchConfig } from "./types";
import { isAt } from "./watch";

// A phone on the place's own time, as most are.
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

/**
 * Whose a notification is when My location and the saved places come together, part, and are saved during a warning.
 * Android has the same rules (WarningRulesTest.java).
 */
const NOW = Date.parse("2026-05-20T21:00:00Z");
type Place = WatchConfig["places"][number];
const here = (lat: number, lon = -97.4392): Place => ({ id: "current", name: "My location", lat, lon });
const home = (lat: number, lon = -97.4392): Place => ({ id: "home", name: "Home", lat, lon });
const alert = (event: string, code: string, more: Partial<WeatherAlert> = {}) =>
  ({ id: code, event, headline: "", severity: "Extreme", sent: "2026-05-20T20:50:00Z", expires: "2026-05-20T21:45:00Z", ends: null, onset: null, areaDesc: "Cleveland, OK", description: "", instruction: null, hazards: {}, tags: [], rank: 70, geometry: null, vtec: `/O.${code}.260520T2050Z-260520T2145Z/`, ...more }) as unknown as WeatherAlert;
const flood = (does: string, until: string) => alert("Flash Flood Warning", `${does}.KOUN.FF.W.0062`, { expires: until });
const tornado = (tags: string[] = []) => alert("Tornado Warning", "NEW.KOUN.TO.W.0051", { tags, rank: 90 });

function device() {
  const kv = new Map<string, string>();
  const screen = new Map<number, string>();
  let sounds: string[] = [];
  let unsure = false;
  let now = NOW;
  let listed: (p: { lat: number; lon: number }) => WeatherAlert[] = () => [];
  const io = {
    now: () => now,
    listAt: () => now,
    fetchAlerts: async (lat: number, lon: number) => listed({ lat, lon }),
    kvGet: (k: string) => kv.get(k) ?? null,
    kvSet: (k: string, v: string) => void kv.set(k, v),
    notify: (n) => void (screen.set(n.id, `${n.title}, ${n.body}`), sounds.push(n.title)),
    replace: (id, n) => !unsure && void (screen.has(id) && (n ? screen.set(id, `${n.title}, ${n.body}`) : screen.delete(id))),
  } as Partial<EngineIO> as EngineIO;
  return {
    kv,
    /** Nobody can say what's still showing: a service worker that doesn't answer. */
    unsure: (is: boolean) => void (unsure = is),
    lists: (at: typeof listed) => void (listed = at),
    /** A check, some minutes after the last one: what made a sound, and what's on the screen then. */
    async check(places: Place[], minutes = 2) {
      now += minutes * 60_000;
      sounds = [];
      await checkWarnings({ settings: { enabled: true, level: "warnings", watchCurrent: true }, places, rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "" } }, io);
      return { sounds, screen: [...screen.values()].map((s) => s.replace(/(?:Take cover|Move to higher ground) now\. /, "").replace(/Until (\S+ [AP]M)\.\s?|Cleveland, OK/g, "$1").trim()).sort() };
    },
  };
}

describe("whose a notification is", () => {
  it("home is told of a warning extended to it, though My location was told of it a kilometer away", async () => {
    const d = device();
    const wind = (does: string) => alert("High Wind Warning", `${does}.KOUN.HW.W.0003`, { expires: "2026-05-21T12:00:00Z" });
    // A county line between the two.
    d.lists(({ lat }) => (lat > 35.23 ? [wind("NEW")] : []));
    expect((await d.check([here(35.2325), home(35.2226)])).sounds).toEqual(["High Wind Warning: My location"]);
    expect((await d.check([here(35.2226), home(35.2226)])).sounds).toEqual([]);
    d.lists(() => [wind("EXA")]);
    expect((await d.check([here(35.2226), home(35.2226)])).sounds).toEqual(["High Wind Warning: Home"]);
  });

  it.each([
    ["rounded into the next square", 35.22252, 35.2225],
    ["200 m off", 35.2225, 35.2243],
  ])("a place saved during a warning (%s) keeps its notification up to date, and it goes away in the end", async (_, was, saved) => {
    const d = device();
    d.lists(() => [flood("NEW", "2026-05-20T21:45:00Z")]);
    await d.check([here(was)]);
    const both = [here(was), home(saved)];
    expect(await d.check(both)).toEqual({ sounds: [], screen: ["Flash Flood Warning: Home, 4:45 PM"] });
    d.lists(() => [flood("EXT", "2026-05-20T23:30:00Z")]);
    expect(await d.check(both)).toEqual({ sounds: [], screen: ["Flash Flood Warning: Home, 6:30 PM"] });
    d.lists(() => []);
    await d.check(both);
    expect((await d.check(both)).screen).toEqual([]);
  });

  it("a cancelled warning's goes away after a few steps too", async () => {
    const d = device();
    d.lists(() => [tornado()]);
    expect((await d.check([here(35.2226)])).screen).toHaveLength(1);
    d.lists(() => []);
    await d.check([here(35.2241)]);
    expect((await d.check([here(35.2241)])).screen).toEqual([]);
  });

  it("a spot noted before they were exact to 100 m is still the same place", () => {
    expect(isAt("35.22,-97.44", here(35.2249, -97.4351))).toBe(true);
    expect(isAt("35.22,-97.44", here(35.24))).toBe(false);
    expect(isAt("35.220,-97.440", here(35.2249, -97.4351))).toBe(false);
  });

  it("My location's isn't left behind when the saved place beside it is chosen", async () => {
    const d = device();
    const [away, saved] = [here(35.2276), home(35.2226)];
    d.lists(() => [flood("NEW", "2026-05-20T21:45:00Z")]);
    expect((await d.check([away, saved])).screen).toEqual(["Flash Flood Warning: Home, 4:45 PM", "Flash Flood Warning: My location, 4:45 PM"]);
    d.lists(() => [flood("EXT", "2026-05-20T23:30:00Z")]);
    expect((await d.check([here(35.2226), saved])).screen).toEqual(["Flash Flood Warning: Home, 6:30 PM"]);
  });

  it("one of a place that is gone goes away at its end", async () => {
    const d = device();
    d.lists(({ lat }) => (lat > 40 ? [] : [flood("NEW", "2026-05-20T21:45:00Z")]));
    const boston = { id: "b", name: "Boston", lat: 42.36, lon: -71.06 };
    await d.check([home(35.2226), boston]);
    expect((await d.check([boston])).screen).toHaveLength(1);
    expect((await d.check([boston], 60)).screen).toEqual([]);
  });

  it("a place deleted by mistake and saved again is told again, and keeps its notification when the warning leaves the other", async () => {
    const d = device();
    const school = { id: "school", name: "School", lat: 35.2316, lon: -97.4392 };
    d.lists(() => [tornado()]);
    await d.check([home(35.2226), school]);
    expect((await d.check([school])).screen).toEqual(["Tornado Warning: School, 4:45 PM"]);
    const both = [home(35.2226), school];
    expect((await d.check(both)).sounds).toEqual(["Tornado Warning: Home"]);
    d.lists(({ lat }) => (lat > 35.23 ? [] : [tornado()]));
    await d.check(both);
    expect(await d.check(both)).toEqual({ sounds: [], screen: ["Tornado Warning: Home, 4:45 PM"] });
  });

  it("a spot saved during a warning keeps its notification though another place near it was told too", async () => {
    const d = device();
    const norman = { id: "norman", name: "Norman", lat: 35.2289, lon: -97.4392 };
    d.lists(() => [tornado()]);
    expect((await d.check([norman, here(35.2226)])).sounds).toHaveLength(2);
    d.lists(({ lat }) => (lat > 35.225 ? [] : [tornado()]));
    const saved = [norman, here(35.2226), home(35.2226)];
    await d.check(saved);
    expect(await d.check(saved)).toEqual({ sounds: [], screen: ["Tornado Warning: Home, 4:45 PM"] });
  });

  it("of two older notes for one spot the worse one is taken over: an emergency told here isn't told again", async () => {
    const d = device();
    d.lists(() => [tornado()]);
    // Home is deleted: My location goes on with its notification, and home's note is still there.
    await d.check([here(35.2226), home(35.2226)]);
    await d.check([here(35.2226)]);
    d.lists(() => [tornado(["TORNADO EMERGENCY"])]);
    expect((await d.check([here(35.2226)])).sounds).toEqual(["Tornado Emergency: My location"]);
    expect(await d.check([here(35.2226), { ...home(35.2226), id: "again" }])).toEqual({ sounds: [], screen: ["Tornado Emergency: Home, 4:45 PM"] });
  });

  // Extended, a flood warning goes on past the end that an older note of the same notification has.
  const boston = here(42.36, -71.06);
  const oklahoma = (does: string, until: string) => ({ lat }: { lat: number }) => (lat > 40 ? [] : [flood(does, until)]);
  it.each([
    ["Home, deleted by mistake and saved again", [[here(35.2226)], [here(35.2226), home(35.2226)], [boston, home(35.2226)]], [boston], [boston, home(35.2226)], "Home"],
    ["My location, with another saved town looked at for a minute", [[here(35.2226), home(35.2226)], [here(35.2226)]], [boston, { ...boston, id: "b" }], [here(35.2226)], "My location"],
    ["My location, off and on again", [[here(35.2226), home(35.2226)], [here(35.2226)]], [], [here(35.2226)], "My location"],
  ])("a spot with two notes is told again after its notification went, though one says it goes on: %s", async (_, before, without, again, name) => {
    const d = device();
    d.lists(oklahoma("NEW", "2026-05-20T21:45:00Z"));
    for (const places of before) await d.check(places);
    d.lists(oklahoma("EXT", "2026-05-20T23:30:00Z"));
    expect((await d.check(before.at(-1)!, 20)).screen).toHaveLength(1);
    // Past the first end.
    expect((await d.check(without, 30)).screen).toEqual([]);
    const rung = `Flash Flood Warning: ${name}`;
    expect(await d.check(again)).toEqual({ sounds: [rung], screen: [`${rung}, 6:30 PM`] });
    expect(await d.check(again)).toEqual({ sounds: [], screen: [`${rung}, 6:30 PM`] });
  });

  it("one left behind by a place that's gone is tried again while nobody can say whether it's still up", async () => {
    const d = device();
    d.lists(oklahoma("NEW", "2026-05-20T21:45:00Z"));
    await d.check([home(35.2226)]);
    d.unsure(true);
    expect((await d.check([boston], 60)).screen).toHaveLength(1);
    d.unsure(false);
    expect((await d.check([boston])).screen).toEqual([]);
  });

  it("a warning that left a place and covers it again is told again, and one missing from a single list isn't", async () => {
    const d = device();
    const at = [home(35.2226)];
    const on = () => [tornado()];
    d.lists(on);
    await d.check(at);
    d.lists(() => []);
    expect((await d.check(at)).screen).toHaveLength(1);
    d.lists(on);
    expect((await d.check(at)).sounds).toEqual([]);
    d.lists(() => []);
    await d.check(at);
    expect((await d.check(at)).screen).toEqual([]);
    d.lists(on);
    expect(await d.check(at)).toEqual({ sounds: ["Tornado Warning: Home"], screen: ["Tornado Warning: Home, 4:45 PM"] });
  });

  it("two places have two when it gets worse, also after one took over the other's", async () => {
    const d = device();
    d.lists(() => [tornado()]);
    await d.check([here(35.2226)]);
    await d.check([here(35.2226), home(35.2226)]);
    const driven = [here(35.26), home(35.2226)];
    await d.check(driven);
    d.lists(() => [tornado(["TORNADO EMERGENCY"])]);
    const { sounds, screen } = await d.check(driven);
    expect(sounds.sort()).toEqual(["Tornado Emergency: Home", "Tornado Emergency: My location"]);
    expect(screen.filter((s) => s.startsWith("Tornado Emergency"))).toHaveLength(2);
  });
});
