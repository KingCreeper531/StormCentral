import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { baseRank } from "../alerts";
import { placeAlerts } from "./place-alerts";
import { broadcastWarnings, withOwnList } from "./warnings";

const NOW = Date.parse("2026-10-20T22:00:00Z");
const alert = (p: Partial<WeatherAlert>): WeatherAlert => ({ id: "x", event: "Tornado Warning", tags: [], rank: 1, expires: "2026-10-20T22:45:00Z", ends: null, ...p }) as WeatherAlert;

it("follows official warnings in effect, each once, most serious first", () => {
  const tor = alert({ id: "t", rank: 9 });
  const svr = alert({ id: "s", event: "Severe Thunderstorm Warning", rank: 5 });
  const over = alert({ id: "f", event: "Flash Flood Warning", rank: 4, expires: "2026-10-20T21:00:00Z" });
  const watch = alert({ id: "w", event: "Tornado Watch", rank: 8 });
  const spotter = alert({ id: "sp", source: "spotter", rank: 10 });
  expect(broadcastWarnings([svr, watch, over, spotter, tor, tor], NOW).map((a) => a.id)).toEqual(["t", "s"]);
});

it("counts a warning once through its updates, and never goes back to the version before", () => {
  const first = alert({ id: "t1", ends: "2026-10-20T22:20:00Z" });
  const update = alert({ id: "t2", ends: "2026-10-20T22:30:00Z", references: ["t0", "t1"] });
  expect(broadcastWarnings([update, first], NOW).map((a) => a.id)).toEqual(["t2"]);
  // The update ended it sooner: at ten past, the older version isn't on again.
  const sooner = alert({ id: "t3", ends: "2026-10-20T22:05:00Z", references: ["t1"] });
  expect(broadcastWarnings([sooner, first], NOW + 10 * 60_000)).toEqual([]);
});

describe("the national list with the place's own", () => {
  const list = (updated: string, ...alerts: WeatherAlert[]) => ({ alerts, updated: `2026-10-20T${updated}Z` });
  const tor = alert({ id: "t", geometry: { type: "Polygon", coordinates: [] } });
  const ids = (alerts: readonly WeatherAlert[]) => alerts.map((a) => a.id);
  it("takes a warning only the own list has when that list is the newer one", () => {
    expect(ids(withOwnList(list("22:00:00"), list("22:00:30", tor)))).toEqual(["t"]);
    expect(ids(withOwnList(undefined, list("21:59:00", tor)))).toEqual(["t"]);
  });
  it("lets go of one the NWS cancelled, although an old own list still has it", () => {
    expect(withOwnList(list("22:00:30"), list("22:00:00", tor))).toEqual([]);
    expect(ids(withOwnList(list("22:00:30", tor), undefined))).toEqual(["t"]);
  });
  it("keeps what the national list never has: one without a polygon", () => {
    expect(ids(withOwnList(list("22:00:30"), list("22:00:00", alert({ id: "z", geometry: null }))))).toEqual(["z"]);
  });
});

describe("what else is out for the place", () => {
  const out = (...events: string[]) => placeAlerts(events.map((event, i) => alert({ id: event, event, rank: 50 - i })), NOW);
  it("is its most serious warning, watch or advisory", () => {
    expect(out("Winter Storm Warning", "Wind Advisory")).toEqual({ other: "Winter Storm Warning", none: false });
    expect(placeAlerts([alert({ event: "Wind Advisory", expires: "2026-10-20T21:00:00Z" })], NOW)).toEqual({ other: null, none: true });
  });
  it("includes orders, whatever they are called, before anything else", () => {
    expect(out("Evacuation Immediate").other).toBe("Evacuation Immediate");
    expect(out("Tornado Watch", "Shelter In Place Warning").other).toBe("Shelter In Place Warning");
    expect(out("Tornado Watch", "Civil Emergency Message").other).toBe("Civil Emergency Message");
    // That 911 can't be called is told too, by its own name: before an advisory, after a warning.
    expect(out("911 Telephone Outage")).toEqual({ other: "911 Telephone Outage", none: false });
    const one = (event: string) => alert({ id: event, event, rank: baseRank(event) });
    expect(placeAlerts([one("Wind Advisory"), one("911 Telephone Outage")], NOW).other).toBe("911 Telephone Outage");
    expect(placeAlerts([one("911 Telephone Outage"), one("Winter Storm Warning")], NOW).other).toBe("Winter Storm Warning");
  });
  it("is nothing only when nothing but statements is left out", () => {
    expect(out()).toEqual({ other: null, none: true });
    expect(out("Special Weather Statement", "Hazardous Weather Outlook", "Short Term Forecast")).toEqual({ other: null, none: true });
    expect(out("Air Quality Alert")).toEqual({ other: null, none: false });
    // The storm warnings are counted on their own.
    expect(out("Tornado Warning")).toEqual({ other: null, none: false });
  });
});

it("has a tornado that is there before a flash flood emergency, as every list does", () => {
  const flood = alert({ id: "f", event: "Flash Flood Warning", rank: 150, tags: ["FLASH FLOOD EMERGENCY"] });
  const seen = alert({ id: "t", rank: 130, tags: ["OBSERVED"] });
  expect(broadcastWarnings([flood, seen], NOW).map((a) => a.id)).toEqual(["t", "f"]);
  expect(broadcastWarnings([flood, { ...seen, tags: [] }], NOW).map((a) => a.id)).toEqual(["f", "t"]);
});
