import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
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
