import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import { translator } from "@/lib/i18n/core";
import { standsAgainst } from "@/lib/warned-hours";
import { pollFor } from "@/modes/registry";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { AnglerModePage } from "./angler-mode";
import { DroneModePage } from "./drone-mode";

const shown = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
const near = vi.hoisted(() => ({ sea: false, zone: "America/Chicago", canada: undefined as boolean | null | undefined, partial: undefined as true | undefined, world: undefined as object | undefined, worldMin: 0, silent: false, failed: false }));
// Drawn as on the server, a question that has failed looks like one just asked.
vi.mock("@/hooks/use-world-warnings", async (real) => {
  const theirs = await real<{ useWorldPlace: (...a: unknown[]) => object }>();
  return { ...theirs, useWorldPlace: (...a: unknown[]) => ({ ...theirs.useWorldPlace(...a), ...(near.silent && { failureCount: 1 }) }) };
});
vi.mock("@/lib/sea-near", () => ({ seaNear: () => near.sea }));
vi.mock("@/lib/i18n/use-t", async (real) => ({ ...(await real<object>()), useLang: () => shown.lang, useT: () => translator(shown.lang) }));
vi.mock("@/lib/first-visit", async (real) => ({ ...(await real<object>()), isExample: () => false }));

/** Noon in Norman, on a calm, clear day. */
const NOW = Date.parse("2026-06-24T17:00:00Z");
const H = 3_600_000;
const iso = (h: number) => new Date(NOW + h * H).toISOString();
const alert = (event: string, from: number, to: number, o: Partial<WeatherAlert> = {}): WeatherAlert =>
  ({ id: event, event, headline: null, severity: "Severe", urgency: "Expected", certainty: "Likely", sent: iso(-1), effective: iso(-1), onset: iso(from), expires: iso(to), ends: iso(to), areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#888", rank: 30, motion: null, geometry: null, source: "nws", ...o }) as WeatherAlert;

function calm(): Forecast {
  const start = Date.parse("2026-06-24T05:00:00Z") / 1000;
  const time = Array.from({ length: 96 }, (_, i) => start + i * 3600);
  const all = (v: number) => time.map(() => v);
  const days = [0, 1, 2, 3];
  return {
    lat: DEFAULT_LOCATION.lat, lon: DEFAULT_LOCATION.lon, elevation: 350, timezone: near.zone, utcOffsetSeconds: -18_000, fetchedAt: NOW, minutely15: null,
    current: { time: NOW / 1000, temp: 24, feelsLike: 24, rh: 40, code: 0, cloud: 0, isDay: 1, precip: 0, windSpeed: 2, windDir: 180, windGust: 3, pressureMsl: 1015, surfacePressure: 975 },
    hourly: { time, temp: all(24), feelsLike: all(24), dewPoint: all(8), rh: all(40), precip: all(0), precipProb: all(0), snowfall: all(0), code: all(0), cloud: all(0), cloudLow: all(0), cloudMid: all(0), cloudHigh: all(0), visibility: all(30_000), wind10: all(2), wind80: all(3), wind120: all(3), wind180: all(3), dir10: all(180), dir80: all(180), dir120: all(180), dir180: all(180), gust10: all(3), pressureMsl: all(1015), surfacePressure: all(975), isDay: all(1), uv: all(3), cape: all(0) },
    daily: { time: days.map((d) => start + d * 86_400), code: days.map(() => 0), tMax: days.map(() => 28), tMin: days.map(() => 18), sunrise: days.map(() => null), sunset: days.map(() => null), precipSum: days.map(() => 0), precipProbMax: days.map(() => 0), uvMax: days.map(() => 5), windMax: days.map(() => 3), gustMax: days.map(() => 4), windDir: days.map(() => 180) },
  } as unknown as Forecast;
}

/** The page's words. `min`: how old the place's list of warnings is. `list`: what else the answer says of it. */
function page(part: typeof DroneModePage, alerts: WeatherAlert[], min = 0, list: object = {}, country: WeatherAlert[] = [], sea?: WeatherAlert[], seaMin = 0): string {
  const client = new QueryClient();
  if (!near.failed) client.setQueryData(qk.forecast(DEFAULT_LOCATION), calm());
  else client.getQueryCache().build(client, { queryKey: qk.forecast(DEFAULT_LOCATION) }).setState({ status: "error", error: new Error("HTTP 503"), errorUpdateCount: 1, fetchFailureCount: 1 });
  client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: new Date(NOW - min * 60_000).toISOString(), ...list }, { updatedAt: NOW - min * 60_000 });
  if (country.length) client.setQueryData(qk.nationalAlerts, { alerts: country, updated: new Date(NOW).toISOString() }, { updatedAt: NOW });
  if (sea) client.setQueryData(["waterAlerts", DEFAULT_LOCATION.lat.toFixed(3), DEFAULT_LOCATION.lon.toFixed(3)], { alerts: sea, farther: sea.filter((a) => a.id.startsWith("far ")).map((a) => a.id), canada: near.canada, partial: near.partial }, { updatedAt: NOW - seaMin * 60_000 });
  if (near.world) client.setQueryData(["world", "place", DEFAULT_LOCATION.lat.toFixed(3), DEFAULT_LOCATION.lon.toFixed(3)], near.world, { updatedAt: NOW - near.worldMin * 60_000 });
  // What the satellites and the sun do is known, and quiet.
  client.setQueryData(qk.kp, { series: Array.from({ length: 20 }, (_, i) => ({ time: iso(3 * i - 30), kp: 1, source: "observed" })), maxNext24h: 1 });
  client.setQueryData(qk.gnss(DEFAULT_LOCATION), { elementsFetched: iso(-1), time: NOW, count: 24, byConstellation: {}, sats: [], dop: null, timeline: Array.from({ length: 30 }, (_, i) => ({ time: NOW + i * H, count: 24, pdop: 1 })) });
  return renderToString(createElement(QueryClientProvider, { client }, createElement(part))).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/[\u00a0\u202f]/g, " ").replace(/&#x27;/g, "'").replace(/ CDT/g, "");
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  setClock(0, true);
});
afterEach(() => {
  vi.useRealTimers();
  setClock(0, false);
  shown.lang = "en";
  Object.assign(near, { sea: false, zone: "America/Chicago", canada: undefined, partial: undefined, world: undefined, worldMin: 0, silent: false, failed: false });
});

describe("what stands against an hour outdoors", () => {
  const tornado = alert("Tornado Warning", -0.2, 0.75);
  const watch = alert("Severe Thunderstorm Watch", -1, 6);
  const at = (alerts: WeatherAlert[], h: number, known = true) => standsAgainst(alerts, known, NOW + h * H, NOW + (h + 1) * H, NOW)?.level ?? null;
  it("a warning for the hours it covers, then a watch; nobody knowing weighs more than the watch, less than the warning", () => {
    expect([0, 1, 7].map((h) => at([watch, tornado], h))).toEqual(["stop", "care", null]);
    expect([0, 1, 7].map((h) => at([watch, tornado], h, false))).toEqual(["stop", "unknown", "unknown"]);
    // One for tonight leaves the afternoon alone, one without an end that can be read holds.
    expect([0, 9].map((h) => at([alert("Tornado Warning", 9, 10)], h))).toEqual([null, "stop"]);
    expect(at([alert("Tornado Warning", -1, 1, { ends: "", expires: "" })], 5)).toBe("stop");
  });
  it("not one that's over, nor a river's flood for weeks, nor an advisory", () => {
    expect(at([alert("Tornado Warning", -2, -1), alert("Flood Warning", -90, 300), alert("Heat Advisory", -1, 9)], 0)).toBeNull();
  });
  it("strong wind, surf, the sea at the coast and winter storms, though they lead no page; not heat, cold or a mere watch", () => {
    // Chatham, Massachusetts, December 28, 2026: "64 of 100, good" for fishing, with gusts up to 65 mph to come.
    for (const event of ["High Wind Warning", "Coastal Flood Warning", "Lakeshore Flood Warning", "High Surf Warning", "Gale Warning", "Storm Warning", "Hurricane Force Wind Warning", "Winter Storm Warning", "Blizzard Warning", "Ice Storm Warning", "Storm Surge Warning", "Lake Effect Snow Warning", "Hazardous Seas Warning", "Ashfall Warning"])
      expect([0, 5].map((h) => at([alert(event, 5, 17)], h)), event).toEqual([null, "stop"]);
    for (const event of ["Wind Advisory", "High Wind Watch", "Extreme Cold Warning", "Wind Chill Warning", "Extreme Heat Warning", "Flood Watch", "Small Craft Advisory", "Freeze Warning", "Red Flag Warning"]) expect(at([alert(event, -1, 9)], 0), event).toBeNull();
    // Canada's yellow ones; orange and red count by their color.
    const canada = (event: string) => at([alert(event, -1, 9, { source: "eccc" })], 0);
    for (const event of ["Coastal Flooding Warning", "Wind Warning", "Snowfall Warning", "Snowstorm Warning", "Blowing Snow Warning", "Freezing Rain Warning"]) expect(canada(event), event).toBe("stop");
    for (const event of ["Flash Freeze Warning", "Rainfall Warning", "Air Quality Warning", "Extreme Cold Warning"]) expect(canada(event), event).toBeNull();
  });
});

describe("an advisory about being out there", () => {
  it("is said beside the bite index, and leaves the index", () => {
    for (const event of ["Small Craft Advisory", "High Surf Advisory", "Dense Fog Advisory", "Wind Advisory", "Coastal Flood Advisory"]) {
      const s = page(AnglerModePage, [alert(event, -1, 3)]);
      expect(s, event).toContain(`${event} until 3:00 PM: it can be dangerous on the water and along the shore.`);
      expect(s).toContain("Main factors");
    }
    for (const event of ["Heat Advisory", "Wind Chill Advisory", "Winter Weather Advisory"]) expect(page(AnglerModePage, [alert(event, -1, 3)]), event).not.toContain("Safety:");
    // What weighs more is said instead.
    expect(page(AnglerModePage, [alert("Small Craft Advisory", -1, 3), alert("Gale Warning", 5, 9)])).toContain("stay off the water");
  });
  it("makes an hour of flying yellow where the forecast has neither the wind nor the fog, and never red", () => {
    for (const event of ["Wind Advisory", "Dense Fog Advisory", "Blowing Dust Advisory", "Dust Advisory", "Ashfall Advisory"]) {
      const s = page(DroneModePage, [alert(event, -1, 2)]);
      expect(s, event).toContain("1 PM: Fly with caution");
      expect(s).toContain("2 PM: Good to fly");
      expect(s).toContain(`Official warnings|${event} until 2:00 PM`);
      expect(s).not.toContain("12 PM: Grounded");
    }
    expect(page(DroneModePage, [alert("Small Craft Advisory", -1, 2)])).toContain("12 PM: Good to fly");
  });
});

describe("a warning at the water", () => {
  const NOT_SAFETY = "How likely fish are to bite, not whether it's safe out there.";
  const good = /\|(Good|Excellent|Buena|Excelente)\|/;
  it("leaves nothing green or called good beside it, also hours before it begins", () => {
    expect(page(AnglerModePage, [])).toMatch(good);
    for (const list of [[alert("High Wind Warning", 4, 16)], [alert("Tsunami Advisory", 4, 9)]]) {
      const s = page(AnglerModePage, list);
      expect(s).not.toMatch(good);
      expect(s).toContain(NOT_SAFETY);
      expect(s).toContain("stay off the water.");
      // Its hours in the chart carry its name.
      expect(s).toContain(`|${list[0]!.event}|Solunar major period`);
    }
    // Nobody can say.
    expect(page(AnglerModePage, [], 15)).not.toMatch(good);
    // Tomorrow evening's leaves today alone.
    expect(page(AnglerModePage, [alert("High Wind Warning", 30, 40)])).toMatch(good);
    shown.lang = "es";
    const es = page(AnglerModePage, [alert("High Wind Warning", 4, 16)]);
    expect(es).not.toMatch(good);
    expect(es).toContain("no si es seguro salir");
  });
  it("isn't called good under an advisory that is on, at a pond as at the sea, and says why", () => {
    const events = ["Wind Advisory", "Lake Wind Advisory", "High Surf Advisory", "Coastal Flood Advisory", "Lakeshore Flood Advisory", "Dense Fog Advisory", "Cold Water Advisory", "Small Craft Advisory", "Beach Hazards Statement"];
    for (const event of events) {
      const own = page(AnglerModePage, [alert(event, -1, 6)]);
      expect(own, event).not.toMatch(good);
      expect(own, event).toContain(NOT_SAFETY);
      expect(own, event).toContain(`${event} until 6:00 PM: it can be dangerous on the water and along the shore.`);
    }
    expect(page(AnglerModePage, [], 0, {}, [], [alert("Small Craft Advisory", -1, 6)])).not.toMatch(good);
    // The town's own word of care comes after the order for the water beside it.
    expect(page(AnglerModePage, [alert("Coastal Flood Advisory", -1, 9)], 0, {}, [], [alert("Gale Warning", -1, 10)])).toMatch(/Gale Warning until 10:00 PM: stay off the water\.\|Coastal Flood Advisory until/);
    expect(page(AnglerModePage, [alert("Heat Advisory", -1, 6)])).toMatch(good);
  });
  it("before an advisory keeps its word, and names the hours", () => {
    const s = page(AnglerModePage, [alert("Small Craft Advisory", 2, 6)]);
    expect(s).toMatch(good);
    expect(s).toContain("|Small Craft Advisory|Solunar major period");
    expect(s).not.toContain(NOT_SAFETY);
  });
  it("takes a tsunami advisory for a warning, but not for flying", () => {
    expect(page(AnglerModePage, [alert("Tsunami Advisory", -1, 8)])).toMatch(/Tsunami Advisory until 8:00 PM: stay off the water\./);
    expect(page(DroneModePage, [alert("Tsunami Advisory", -1, 8)])).toContain("12 PM: Good to fly");
  });
  it("asks to look again where a gale, a hurricane or high water may come", () => {
    for (const event of ["Gale Watch", "Storm Watch", "Hurricane Watch", "Tropical Storm Watch", "Storm Surge Watch", "High Wind Watch", "Coastal Flood Watch", "Coastal Flooding Watch", "Snow Squall Watch", "Tsunami Watch"])
      expect(page(AnglerModePage, [alert(event, 6, 20)]), event).toContain("is possible, so check again before you go out.");
    for (const event of ["Beach Hazards Statement", "Rip Current Statement"]) expect(page(AnglerModePage, [alert(event, -1, 20)]), event).toContain("it can be dangerous on the water and along the shore.");
    for (const event of ["Flood Watch", "Winter Storm Watch", "Fire Weather Watch"]) expect(page(AnglerModePage, [alert(event, -1, 20)]), event).not.toContain("Safety:");
  });
  it("names the one that lasts longest, and what is on until a warning begins or a watch is about", () => {
    const small = alert("Small Craft Advisory", -1, 21);
    const both = page(AnglerModePage, [alert("Dense Fog Advisory", -1, 3), small]);
    expect(both).toMatch(/Safety: \|Small Craft Advisory until \w+ 9:00 AM: it can/);
    expect(page(AnglerModePage, [alert("Gale Warning", 15, 22), small])).toMatch(/Gale Warning from [^.]*: stay off the water\.\|Small Craft Advisory until [^.]*: it can be dangerous/);
    expect(page(AnglerModePage, [alert("Severe Thunderstorm Watch", -1, 3), small])).toMatch(/storms are likely, so be careful on the water\.\|Small Craft Advisory until/);
    expect(page(AnglerModePage, [alert("Small Craft Advisory", -1, 6), alert("Gale Watch", 6, 20)])).toMatch(/along the shore\.\|Gale Watch from [^.]* is possible/);
    // Under one that is on, that one alone.
    expect(page(AnglerModePage, [alert("Gale Warning", -1, 9), small])).not.toContain("it can be dangerous");
  });
});

describe("a harbor town", () => {
  const sea = (alerts: WeatherAlert[], own: WeatherAlert[] = []) => page(AnglerModePage, own, 0, {}, [], alerts);
  it("is told what is out for the water beside it, and whose it is", () => {
    const s = sea([alert("Small Craft Advisory", -1, 9)]);
    expect(s).toMatch(/\|On the water off \w+, Small Craft Advisory until 9:00 PM: it can be dangerous on the water and along the shore\./);
    expect(s).toContain("|Small Craft Advisory|Solunar major period");
    // A gale out there is as good as a warning here.
    const gale = sea([alert("Gale Warning", 4, 16)]);
    expect(gale).toMatch(/On the water off \w+, Gale Warning from 4:00 PM [^|]*: stay off the water\./);
    expect(gale).not.toMatch(/\|(Good|Excellent)\|/);
    shown.lang = "es";
    expect(sea([alert("Small Craft Advisory", -1, 9)])).toMatch(/En el agua frente a \w+, Advertencia para embarcaciones pequeñas/);
  });
  it("still hears its own first, each once", () => {
    const own = alert("Coastal Flood Advisory", -1, 30);
    const s = sea([alert("Small Craft Advisory", -1, 9), own], [own]);
    expect(s).toMatch(/Safety: \|Coastal Flood Advisory until [^|]*\|On the water off \w+, Small Craft Advisory/);
    expect(s.match(/Coastal Flood Advisory until/g)).toHaveLength(1);
    // With nothing out nothing is said.
    expect(sea([])).not.toContain("Safety:");
  });
});

describe("the sea's warnings", () => {
  // The default place is inland; its water stands in for a harbor town's.
  const sea = (alerts: WeatherAlert[], min = 0) => page(AnglerModePage, [], 0, {}, [], alerts, min);
  it("under a tropical storm's or a hurricane's there is no good index", () => {
    for (const event of ["Tropical Storm Warning", "Hurricane Warning"]) {
      const s = sea([alert(event, -1, 9)]);
      expect(s, event).toMatch(new RegExp(`On the water off \\w+, ${event} until 9:00 PM: stay off the water\\.`));
      expect(s).not.toMatch(/\|(Good|Excellent)\||Main factors/);
    }
  });
  it("says that a worse one is out farther off", () => {
    const s = sea([alert("Gale Warning", -1, 7, { id: "far 1" }), alert("Small Craft Advisory", -1, 9)]);
    expect(s).toMatch(/Farther out off \w+, Gale Warning until 7:00 PM: stay off the water\./);
  });
  it("of two in a row says the last one's end", () => {
    expect(sea([alert("Gale Warning", -1, 2), alert("Storm Warning", 2, 20)])).toMatch(/Gale Warning until 2:00 PM, then Storm Warning from 2:00 PM until \w+ 8:00 AM: stay off the water\./);
    expect(sea([alert("Gale Warning", -1, 2, { id: "1" }), alert("Gale Warning", 2, 8, { id: "2" })])).toMatch(/Gale Warning until 8:00 PM: stay off the water\./);
    // One that is on already and goes on (Norfolk, Virginia).
    expect(sea([alert("Storm Warning", -1, 2), alert("Gale Warning", -3, 8)])).toMatch(/Storm Warning until 2:00 PM, then Gale Warning until 8:00 PM: stay off the water\./);
    // Hours apart is said as well, but not what comes in two days.
    expect(sea([alert("Gale Warning", -1, 2), alert("Storm Warning", 9, 20)])).toMatch(/Gale Warning until 2:00 PM, then Storm Warning from 9:00 PM until \w+ 8:00 AM: stay/);
    expect(sea([alert("Gale Warning", -1, 2, { id: "1" }), alert("Gale Warning", 9, 20, { id: "2" })])).toMatch(/Gale Warning until 2:00 PM, then Gale Warning from 9:00 PM until/);
    expect(sea([alert("Gale Warning", -1, 2), alert("Storm Warning", 30, 40)])).toMatch(/Gale Warning until 2:00 PM: stay/);
  });
  it("of three names the last end too, and one that has none", () => {
    expect(sea([alert("Storm Warning", -1, 2), alert("Gale Warning", 2, 5), alert("Hazardous Seas Warning", 5, 20)])).toMatch(/Storm Warning until 2:00 PM, then Gale Warning from 2:00 PM until 5:00 PM, then Hazardous Seas Warning from 5:00 PM until \w+ 8:00 AM: stay off/);
    // Point Roberts, Washington: the American one ends, Canada's farther out goes on.
    const canadas = alert("Gale Warning", 0, 0, { id: "far 1", source: "eccc", atSea: true, onset: undefined, ends: null, expires: "", severity: "Unknown" });
    expect(sea([alert("Gale Warning", -1, 4), canadas])).toMatch(/Gale Warning until 4:00 PM, then Gale Warning, no end given: stay off/);
    // An advisory's line doesn't repeat the warning's.
    expect(sea([alert("Small Craft Advisory", -1, 3), alert("Gale Warning", 5, 9)])).toMatch(/Gale Warning from 5:00 PM until 9:00 PM: stay off the water\.\|On the water off \w+, Small Craft Advisory until 3:00 PM: it can/);
  });
  it("off a Canadian town are Environment Canada's, with its name, the part they're for and no end made up", () => {
    Object.assign(near, { sea: true, zone: "America/Winnipeg", canada: true });
    const canadas = (event: string, areaDesc = "") => alert(event, 0, 0, { source: "eccc", atSea: true, onset: undefined, ends: null, expires: "", severity: "Unknown", areaDesc });
    const gale = sea([canadas("Gale Warning", "Eastern Lake Ontario")]);
    expect(gale).toMatch(/On the water off \w+, Gale Warning \(Eastern Lake Ontario\): stay off the water\./);
    expect(gale).toContain("Data source: Environment and Climate Change Canada.");
    expect(gale).not.toMatch(/We don't have Environment Canada's|\|(Good|Excellent)\|/);
    // Strong wind there is a small craft advisory's: a word of care, no order.
    for (const event of ["Strong Wind Warning", "Special Ice Warning"]) {
      const s = sea([canadas(event)]);
      expect(s, event).toContain(`${event}: it can be dangerous on the water and along the shore.`);
      expect(s, event).not.toMatch(/stay off the water|\|(Good|Excellent)\|/);
    }
    expect(sea([])).not.toMatch(/Environment|Safety:/);
    expect(page(DroneModePage, [], 0, {}, [], [canadas("Gale Warning")])).toContain("Data source: Environment and Climate Change Canada.");
  });
  it("are said to be missing there while Canada's list isn't to be had or is old, or nobody looks after the water", () => {
    Object.assign(near, { sea: true, zone: "America/Winnipeg", canada: false });
    const missing = "We don't have Environment Canada's warnings for the water.";
    expect(sea([])).toContain(missing);
    expect(sea([])).toContain("We can't check the warnings for the water right now.");
    expect(sea([])).not.toMatch(/\|(Good|Excellent)\|/);
    near.canada = true;
    expect(sea([], 20)).toContain(missing);
    // UAV says so too, on either side of the line.
    expect(page(DroneModePage, [], 0, {}, [], [], 20)).toContain(missing);
    near.canada = null;
    expect(page(DroneModePage, [], 0, {}, [], [])).toContain(missing);
    expect(sea([])).toContain(missing);
    expect(sea([])).not.toMatch(/for the water right now|\|(Fair|Good|Excellent)\|/);
    // Not while it's still being asked for.
    for (const part of [AnglerModePage, DroneModePage]) expect(page(part, [])).not.toContain(missing);
    // Over the line a town has its own country's.
    Object.assign(near, { zone: "America/Chicago", canada: false });
    expect(sea([])).not.toMatch(/Environment|right now/);
    expect(page(DroneModePage, [], 0, {}, [], [], 20)).toContain("We can't check the warnings for the water right now.");
  });
  it("isn't called good while the answer about the water is still to come, and says that it's being asked for", () => {
    const good = /\|(Fair|Good|Excellent)\|/;
    expect(page(AnglerModePage, [])).toMatch(good);
    near.sea = true;
    const s = page(AnglerModePage, []);
    expect(s).toContain("Checking the water's warnings.");
    expect(s).not.toMatch(good);
    expect(sea([])).toMatch(good);
  });
  it("isn't called good while one may be missing in the list, on both pages said", () => {
    Object.assign(near, { sea: true, partial: true });
    const s = sea([]);
    expect(s).toContain("Some warnings for the water may be missing.");
    expect(s).not.toMatch(/\|(Fair|Good|Excellent)\||can't check/);
    const uav = page(DroneModePage, [], 0, {}, [], []);
    expect(uav).toContain("Some warnings for the water may be missing.");
    expect(uav).not.toMatch(/Good to fly/);
    shown.lang = "es";
    expect(sea([])).toContain("Es posible que falten algunos avisos para el agua.");
  });
  it("has no good hour for flying either while that answer is still to come or old, and says why", () => {
    const good = /Good to fly/;
    near.sea = true;
    expect(page(DroneModePage, [], 0, {}, [], [])).toMatch(good);
    const asking = page(DroneModePage, []);
    expect(asking).toContain("Checking the water's warnings.");
    expect(asking).not.toMatch(good);
    const old = page(DroneModePage, [], 0, {}, [], [], 20);
    expect(old).toContain("We can't check the warnings for the water right now.");
    expect(old).not.toMatch(good);
    // What is known is named all the same: the gale of the last answer, a watch or an advisory of the place's own.
    expect(page(DroneModePage, [], 0, {}, [], [alert("Gale Warning", -1, 9)], 20)).toMatch(/On the water off \w+, Gale Warning until/);
    for (const event of ["Tornado Watch", "Wind Advisory"]) expect(page(DroneModePage, [alert(event, -1, 6)])).toContain(`${event} until`);
  });
  it("is told once when the place's own list has the update already, and the water's still the gale it replaced", () => {
    near.sea = true;
    const old = alert("Gale Warning", -1, 9, { id: "old" });
    const own = alert("Gale Warning", -1, 12, { id: "new", references: ["old"] });
    expect(page(AnglerModePage, [own], 0, {}, [], [old]).split("Gale Warning").length - 1).toBe(page(AnglerModePage, [own], 0, {}, [], []).split("Gale Warning").length - 1);
    // Another office's, or one the update doesn't name, is said.
    expect(page(AnglerModePage, [alert("Gale Warning", -1, 12, { id: "new" })], 0, {}, [], [old])).toContain("On the water off");
  });
  it("is unknown for a harbor town when the last answer is old, and inland never", () => {
    const inland = sea([], 20);
    expect(inland).not.toContain("We can't check the warnings for the water");
    near.sea = true;
    const s = sea([], 20);
    expect(s).toContain("We can't check the warnings for the water right now.");
    expect(s).not.toMatch(/\|(Good|Excellent)\|/);
    expect(sea([], 5)).toMatch(/\|(Good|Excellent)\|/);
  });
});

describe("a strong thunderstorm's statement, and the wind watches", () => {
  const statement = (description: string) => alert("Special Weather Statement", -0.2, 0.75, { description });
  const storm = statement("At 1210 PM, a strong thunderstorm was near Norman. Wind gusts up to 50 mph and half inch hail are possible.");
  it("leave no hour of theirs good to fly", () => {
    for (const a of [storm, statement("Wind gusts up to 45 mph will follow the front."), ...["High Wind Watch", "Hurricane Watch", "Tropical Storm Watch", "Gale Watch", "Storm Watch", "Typhoon Watch"].map((e) => alert(e, -1, 0.75))]) {
      const s = page(DroneModePage, [a]);
      expect(s, a.event).toContain("12 PM: Fly with caution");
      expect(s).toContain(`Official warnings|${a.event} until 12:45 PM`);
      expect(s).toContain("1 PM: Good to fly");
    }
    expect(page(DroneModePage, [statement("Patchy fog will form in the valleys.")])).toContain("12 PM: Good to fly");
    expect(page(AnglerModePage, [storm])).toContain("storms are likely, so be careful on the water.");
  });
  it("is asked for on both pages", () => {
    for (const mode of ["angler", "drone"] as const) expect(pollFor("waterAlerts", mode), mode).toBeTruthy();
    expect(pollFor("waterAlerts", "daily")).toBe(false);
  });
  it("names a gale off the beach on the UAV page, as a caution", () => {
    const s = page(DroneModePage, [], 0, {}, [], [alert("Gale Warning", -1, 2)]);
    expect(s).toMatch(/Official warnings\|On the water off \w+, Gale Warning until 2:00 PM/);
    expect(s).toContain("12 PM: Fly with caution");
    expect(page(DroneModePage, [], 0, {}, [], [alert("Small Craft Advisory", -1, 2)])).toContain("12 PM: Good to fly");
  });
});

describe("UAV", () => {
  const green = (s: string) => /Good to fly|Bueno para volar|Buenas condiciones/.test(s);
  it("is good to fly on a calm day, and never in an hour with a warning", () => {
    const quiet = page(DroneModePage, []);
    expect(quiet).toContain("12 PM: Good to fly");
    expect(quiet).not.toContain("Official warnings");
    const warned = page(DroneModePage, [alert("Tornado Warning", -0.2, 0.75)]);
    expect(warned).toContain("12 PM: Grounded");
    expect(warned).toContain("1 PM: Good to fly");
    expect(warned).toMatch(/Official warnings\|Tornado Warning until 12:45 PM/);
    const watch = page(DroneModePage, [alert("Tornado Watch", -1, 3)]);
    expect(watch).toContain("2 PM: Fly with caution");
    expect(watch).toContain("3 PM: Good to fly");
  });
  it("has no green hour and no best window while the list is old or not here", () => {
    for (const lang of ["en", "es"] as const) {
      shown.lang = lang;
      const old = page(DroneModePage, [], 15);
      expect(green(old), lang).toBe(false);
      expect(old).toContain(lang === "en" ? "Official warnings|Checking warnings. Last checked 11:45 AM, 15 min ago." : "Avisos oficiales|Comprobando los avisos. ");
    }
    shown.lang = "en";
    expect(page(DroneModePage, [], 15)).toContain("Best window|No window");
  });
});

describe("a warning right beside the place", () => {
  const { lat, lon } = DEFAULT_LOCATION;
  // Its edge is about half a mile east.
  const geometry = { type: "Polygon", coordinates: [[[lon + 0.01, lat - 0.3], [lon + 0.5, lat - 0.3], [lon + 0.5, lat + 0.3], [lon + 0.01, lat + 0.3], [lon + 0.01, lat - 0.3]]] } as WeatherAlert["geometry"];
  it("counts for the hour that's going on, and a river's flood doesn't", () => {
    const beside = (event: string, part: typeof DroneModePage) => page(part, [], 0, {}, [alert(event, -0.2, 0.75, { geometry })]);
    const uav = beside("Tornado Warning", DroneModePage);
    expect(uav).toContain("12 PM: Fly with caution");
    expect(uav).toContain("1 PM: Good to fly");
    expect(beside("Tornado Warning", AnglerModePage)).toMatch(/Tornado Warning right beside [^|]*: stay off the water\./);
    // Nor is it called good to go there.
    expect(beside("Tornado Warning", AnglerModePage)).not.toMatch(/\|(Good|Excellent)\|/);
    expect(beside("Flood Warning", DroneModePage)).toContain("12 PM: Good to fly");
    const angler = beside("Flood Warning", AnglerModePage);
    expect(angler).not.toContain("Safety:");
    expect(angler).not.toContain("stay off the water");
  });
});

describe("where no country's warnings are in our lists", () => {
  it("says so on both pages, and calls a good hour good all the same", () => {
    for (const part of [DroneModePage, AnglerModePage]) {
      expect(page(part, [], 0, { covered: false })).toMatch(/Check (Mexico's|your national) weather service\|The National Weather Service doesn't cover /);
      expect(page(part, [])).not.toContain("doesn't cover");
    }
    near.world = { warnings: [], sources: [], home: "without" };
    expect(page(DroneModePage, [], 0, { covered: false })).toContain("12 PM: Good to fly");
  });
});

describe("a list that may lack a warning", () => {
  it("gives no go-ahead, and says why: one nobody can read, only some of them, or hours old", () => {
    for (const [list, why] of [[{ unread: 1 }, "A weather alert is out that this app can't read"], [{ partial: true }, "Some county-wide alerts may be missing"], [{ old: 10_800 }, "Checking warnings"]] as const) {
      const uav = page(DroneModePage, [], 0, list);
      expect(uav, why).not.toContain("Good to fly");
      expect(uav).toContain(`Official warnings|${why}. Last checked`);
      expect(page(AnglerModePage, [], 0, list)).toContain(`Safety: |${why}. `);
    }
    expect(page(DroneModePage, [], 0, { old: 60 })).toContain("12 PM: Good to fly");
    // What is known to be on still counts.
    expect(page(DroneModePage, [alert("Tornado Warning", -0.2, 0.75)], 0, { partial: true })).toContain("12 PM: Grounded");
  });
});

describe("Angler", () => {
  it("says to stay off the water under a warning, and that nobody can tell", () => {
    expect(page(AnglerModePage, [])).not.toMatch(/Safety:/);
    const warned = page(AnglerModePage, [alert("Tornado Warning", -0.2, 0.75)]);
    expect(warned).toContain("Tornado Warning until 12:45 PM: stay off the water.");
    // Nor how well they bite just now; for tonight's warning that stays.
    expect(warned).not.toContain("Main factors");
    expect(page(AnglerModePage, [alert("Tornado Warning", 9, 10)])).toMatch(/stay off the water\..*Main factors/);
    expect(page(AnglerModePage, [alert("High Wind Warning", 5, 17)])).toContain("High Wind Warning from 5:00 PM until Thu 5:00 AM: stay off the water.");
    expect(page(AnglerModePage, [alert("Tornado Watch", -1, 3)])).toContain("Tornado Watch until 3:00 PM: storms are likely, so be careful on the water.");
    expect(page(AnglerModePage, [], 15)).toMatch(/Safety: \|Checking warnings\. Last checked 11:45 AM, 15 min ago\./);
    shown.lang = "es";
    expect(page(AnglerModePage, [alert("Tornado Warning", -0.2, 0.75)])).toContain("no salgas al agua.");
  });
});

describe("a warning of another country's", () => {
  const good = /\|(Good|Excellent|Buena|Excelente)\|/;
  const w = (o: object) => ({ id: "de:1", source: "de", danger: "wind", severity: "Severe", level: { word: "Red", step: 3, color: "#e53935" }, asks: [], sent: iso(-2), begins: iso(-1), ends: iso(3), where: [], area: null, names: { de: "ORKANBÖEN" }, url: null, ...o });
  const abroad = (part: typeof DroneModePage, warnings: object[]) => {
    near.world = { warnings, sources: [{ id: "de", countries: ["DE"], issuer: "DWD", zone: "Europe/Berlin", tells: { is: "whole", asOf: NOW }, undrawn: [], credit: "DWD", license: { name: "x", url: null }, page: "" }], home: "ours" };
    return page(part, [], 0, { covered: false });
  };
  const NO_LEVEL = { level: null, severity: "Extreme" };

  it("calls no hour under it good at the water, says why, and leaves those after it", () => {
    expect(abroad(AnglerModePage, [])).toMatch(good);
    for (const one of [w({}), w({ level: { word: "Orange", step: 2, color: "#fb8c00" } }), w(NO_LEVEL), w({ maybeWithdrawn: true }), w({ danger: "snow-ice" }), w({ danger: "other" }), w({ level: null, severity: "Unknown" }), w({ danger: "thunderstorm", level: { word: "Yellow", step: 1, color: "#ffeb3b" } }), w({ danger: "thunderstorm", level: null, severity: "Minor" }), w({ danger: "cyclone", level: null, severity: "Moderate" }), w({ danger: "rain", level: null, severity: "Moderate", names: { es: "lluvia tormenta eléctrica" } }), w({ begins: iso(4), ends: iso(9) })]) expect(abroad(AnglerModePage, [one])).not.toMatch(good);
    expect(abroad(AnglerModePage, [w({})])).toMatch(/Wind warning · Red level until 3:00 PM: stay off the water\./);
    expect(abroad(AnglerModePage, [w({ above: 1000 })])).toMatch(/Wind warning · Red level · Only above [\d,]+ ft until 3:00 PM: stay off/);
    // Tomorrow evening's leaves today alone, and so does what isn't about being out there, is milder, for the next town, or over.
    for (const one of [w({ begins: iso(30), ends: iso(40) }), w({ danger: "heat" }), w({ level: { word: "Yellow", step: 1, color: "#ffeb3b" } }), w({ level: null, severity: "Moderate" }), w({ level: null, severity: "Minor" }), w({ danger: "heat", level: null, severity: "Unknown" }), w({ near: true }), w({ somewhere: true }), w({ ends: iso(-0.5) })]) expect(abroad(AnglerModePage, [one])).toMatch(good);
  });
  it("grounds the hours it covers, and with an open end the rest of them", () => {
    const s = abroad(DroneModePage, [w({})]);
    expect(s).toContain("12 PM: Grounded");
    expect(s).toContain("2 PM: Grounded");
    expect(s).toContain("3 PM: Good to fly");
    expect(s).toContain("Official warnings|Wind warning · Red level until 3:00 PM");
    const open = abroad(DroneModePage, [w({ ends: null })]);
    expect(open).not.toContain("Good to fly");
    expect(abroad(DroneModePage, [])).toContain("12 PM: Good to fly");
  });
  it("while its list isn't here, can't be had or is old, no hour is called good without a word", () => {
    const tells = (one: object, min = 0) => {
      near.world = { warnings: [], sources: [{ id: "de", countries: ["DE"], issuer: "DWD", zone: "Europe/Berlin", tells: one, undrawn: [], credit: "DWD", license: { name: "x", url: null }, page: "" }], home: "ours" };
      near.worldMin = min;
      return [AnglerModePage, DroneModePage].map((part) => page(part, [], 0, { covered: false }));
    };
    const cannot = /We can't check warnings right now/;
    for (const [one, min] of [[{ is: "silent" }, 0], [{ is: "old", asOf: NOW - H }, 0], [{ is: "old", asOf: NOW - H, looking: true }, 0]] as const)
      for (const s of tells(one, min)) {
        expect(s, JSON.stringify(one)).toMatch(cannot);
        expect(s, JSON.stringify(one)).not.toMatch(/Good to fly|\|(Good|Excellent)\|/);
      }
    // Our own answer too old, and being asked for again; and none at all yet.
    for (const s of tells({ is: "whole", asOf: NOW }, 20)) expect(s).not.toMatch(/Good to fly|\|(Good|Excellent)\|/);
    for (const s of tells({ is: "looking" })) expect(s).toMatch(/Checking warnings/);
    near.world = undefined;
    for (const part of [AnglerModePage, DroneModePage]) {
      near.silent = false;
      const asking = page(part, [], 0, { covered: false });
      expect(asking).toMatch(/Checking warnings/);
      expect(asking).not.toMatch(/Good to fly|\|(Good|Excellent)\|/);
      near.silent = true;
      const s = page(part, [], 0, { covered: false });
      expect(s).toMatch(cannot);
      expect(s).not.toMatch(/Good to fly|\|(Good|Excellent)\|/);
    }
    near.silent = false;
    for (const s of tells({ is: "partial", asOf: NOW, unread: true, undrawn: false })) {
      expect(s).toMatch(/Some warnings may be missing/);
      expect(s).not.toMatch(/Good to fly|\|(Good|Excellent)\|/);
    }
    // A neighbor that doesn't answer leaves them alone where the place's own country is known, and only there.
    const source = (id: string, is: string) => ({ id, countries: [id.toUpperCase()], issuer: id, zone: "Europe/Berlin", tells: { is, asOf: NOW }, undrawn: [], credit: id, license: { name: "x", url: null }, page: "" });
    near.worldMin = 0;
    for (const [country, own, beside, good] of [["DE", "whole", "silent", true], ["DE", "silent", "whole", false], [null, "whole", "silent", false]] as const) {
      near.world = { warnings: [], sources: [source("de", own), source("no", beside)], home: "ours", country };
      const s = page(DroneModePage, [], 0, { covered: false });
      if (good) expect(s).toContain("Good to fly");
      else expect(s, `${country} ${own}`).not.toContain("Good to fly");
    }
    // Minutes old while our server has just started; one that says little; nobody's in our lists: the word above the hours is enough.
    for (const one of [{ is: "old", asOf: NOW - 6 * 60_000, looking: true }, { is: "quiet", asOf: NOW }]) for (const s of tells(one)) expect(s, one.is).toMatch(/Good to fly|\|(Good|Excellent)\|/);
    near.world = { warnings: [], sources: [], home: "without" };
    for (const part of [AnglerModePage, DroneModePage]) expect(page(part, [], 0, { covered: false })).toMatch(/Good to fly|\|(Good|Excellent)\|/);
  });
  it("has its place above the page without a forecast too", () => {
    near.failed = true;
    for (const part of [AnglerModePage, DroneModePage]) {
      // The part itself loads on its own; until then, what stands in for it.
      expect(abroad(part, [w({})])).toMatch(/^\|Check your national weather service\|.*Couldn't load the forecast/);
      near.world = undefined;
      expect(page(part, [])).not.toMatch(/warning/i);
    }
  });
  it("then the next, in Spanish as well", () => {
    shown.lang = "es";
    expect(abroad(AnglerModePage, [w({ id: "de:2", level: { word: "Violet", step: 4, color: "#880e4f" }, begins: iso(3), ends: iso(9) }), w({})])).toMatch(/Aviso de viento · Nivel rojo hasta .*Aviso de viento · Nivel violeta/);
  });
});

describe("why an hour is grounded", () => {
  it("is said beside the hour, and read out where it begins, not with each hour it lasts", () => {
    const s = page(DroneModePage, [alert("High Wind Warning", 3, 6)]);
    expect(s).toMatch(/3 PM: Grounded \(\d+\)\. [^|]*High Wind Warning/);
    expect(s).toMatch(/4 PM: Grounded \(\d+\)\|/);
    expect(s.match(/PM: [^|]*High Wind Warning/g)).toHaveLength(1);
    // The hour in view is a calm one: nothing is said of it.
    expect(s).toMatch(/gusts [^|]*\|Go\|/);
    // One that is on now stands under it.
    expect(page(DroneModePage, [alert("High Wind Warning", -1, 6)])).toMatch(/gusts [^|]*\|[^|]*High Wind Warning[^|]*\|Go\|/);
  });
  it("in Spanish", () => {
    shown.lang = "es";
    expect(page(DroneModePage, [alert("High Wind Warning", 3, 6)])).toMatch(/En tierra \(\d+\)\. [^|]*viento/i);
  });
});
