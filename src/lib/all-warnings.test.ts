import { describe, expect, it } from "vitest";
import { codesOf, everything, inGroups, knownOf, placesOf } from "./all-warnings";
import { alertCategory, baseRank, hazardColor } from "./alerts";
import type { WeatherAlert } from "./api/types";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const MIN = 60_000;
let made = 0;
const place = { VA: [37.5, -78.5], MD: [39.4, -76.8], NY: [42.8, -75.5], PR: [18.2, -66.4], DC: [38.9, -77.02], off: [39.2, -73.2] } as const;
/** A warning of the weather service's in these places. */
function alert(event: string, where: (keyof typeof place)[] = ["VA"], more: Partial<WeatherAlert> = {}): WeatherAlert {
  const coordinates = where.map((w) => {
    const [lat, lon] = place[w];
    const d = w === "DC" ? 0.02 : 0.2;
    return [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];
  });
  return { id: `a${made++}`, event, headline: null, severity: "Severe", sent: "2026-12-28T06:00:00Z", expires: "2026-12-28T20:00:00Z", ends: "2026-12-28T23:00:00Z", areaDesc: "", description: "", tags: [], hazards: {}, color: hazardColor(event), category: alertCategory(event), geometry: { type: "MultiPolygon", coordinates }, rank: baseRank(event), ...more } as unknown as WeatherAlert;
}
const canadian = (event: string, id: string, more: Partial<WeatherAlert> = {}) => alert(event, ["NY"], { id, source: "eccc", severity: "Moderate", ...more });

type Lists = Parameters<typeof everything>[0];
type Answer = NonNullable<NonNullable<Lists["list"]>["data"]>["answers"][number];
/** The hazard map's list, whole and new unless told otherwise. */
const list = (answer: Partial<Answer> | null = {}, query: object = {}) => {
  const data = answer && { alerts: [], updated: "", failed: [], ...answer };
  return { data: data ? { ...data, answers: [data] } : undefined, sources: [{ data, dataUpdatedAt: data ? NOW - MIN : 0, isError: false, error: null, errorUpdateCount: 0, failureCount: 0, fetchStatus: "idle", ...query }] } as unknown as Lists["list"];
};
const lists = (more: Partial<Lists> = {}): Lists => ({ national: { data: { alerts: [], updated: "" } } as unknown as Lists["national"], warnings: [], noOutline: [], lacking: false, nationalFailed: false, warningsOld: false, canada: null, listed: [], list: list(), ...more });

describe("the warnings by their kind", () => {
  it("the more dangerous kind first, one at sea after those on land, each kind once", () => {
    const kinds = ["Gale Warning", "Storm Warning", "High Surf Warning", "Coastal Flood Warning", "High Wind Warning", "Flood Warning", "Winter Storm Warning", "Gale Warning", "Blizzard Warning", "Snow Squall Warning", "Tsunami Warning", "Winter Storm Warning"];
    const groups = inGroups(kinds.map((event) => alert(event)));
    expect(groups.map((g) => g.event)).toEqual(["Tsunami Warning", "Snow Squall Warning", "Blizzard Warning", "Winter Storm Warning", "Flood Warning", "High Wind Warning", "Coastal Flood Warning", "High Surf Warning", "Storm Warning", "Gale Warning"]);
    expect(groups.map((g) => g.warnings.length)).toEqual([1, 1, 1, 2, 1, 1, 1, 1, 1, 2]);
    expect(groups.filter((g) => g.sea).map((g) => g.event)).toEqual(["Storm Warning", "Gale Warning"]);
    // The same whichever comes first in the feed.
    expect(inGroups([...kinds].reverse().map((event) => alert(event))).map((g) => g.event)).toEqual(groups.map((g) => g.event));
  });

  it("a kind counts as its worst: a dangerous dam break among floods goes first", () => {
    const worst = alert("Flood Warning", ["NY"], { tags: ["PDS"] });
    expect(inGroups([alert("Blizzard Warning"), alert("Flood Warning"), worst]).map((g) => g.event)).toEqual(["Flood Warning", "Blizzard Warning"]);
  });
});

describe("where a kind is", () => {
  const places = (...warnings: WeatherAlert[]) => placesOf(inGroups(warnings)[0]!);
  it("counts states once, by their letters", () => {
    expect(places(alert("High Wind Warning", ["VA", "MD"]), alert("High Wind Warning", ["MD", "NY"]))).toEqual({ codes: ["MD", "NY", "VA"], elsewhere: false, only: null, states: 3, provinces: 0, dc: false });
    // Those the weather service names itself count, not our outlines.
    expect(codesOf(alert("Snow Squall Warning", ["VA"], { states: ["MD", "PA"] }))).toEqual(["MD", "PA"]);
  });
  it("Washington isn't a state, and has no coast", () => {
    expect(places(alert("High Wind Warning", ["DC", "MD"]))).toMatchObject({ codes: ["DC", "MD"], states: 1, dc: true });
    expect(places(alert("Gale Warning", ["off"]))).toMatchObject({ codes: ["NJ"], only: "NJ", states: 1 });
  });
  it("gives no number that would leave some out: a territory, islands of no state, one without an outline", () => {
    expect(places(alert("High Surf Warning", ["PR", "NY"]))).toMatchObject({ codes: ["NY", "PR"], states: 0, elsewhere: false });
    const pohnpei = alert("High Surf Warning", [], { geometry: { type: "Polygon", coordinates: [[[158, 6.8], [158.3, 6.8], [158.3, 7], [158, 7], [158, 6.8]]] } });
    expect(places(pohnpei, alert("High Surf Warning", ["NY"]))).toMatchObject({ codes: ["NY"], elsewhere: true, states: 0 });
    expect(places(alert("High Surf Warning", ["NY"]), alert("High Surf Warning", [], { geometry: null }))).toMatchObject({ codes: ["NY"], elsewhere: false, only: null, states: 0 });
    expect(places(alert("High Surf Warning", [], { geometry: null }))).toBeNull();
  });
  it("Canada's are told by province, from its own ids", () => {
    expect(places(canadian("Wind Warning", "eccc-NS-1"), canadian("Wind Warning", "eccc-BC-2"))).toMatchObject({ codes: ["BC", "NS"], states: 0, provinces: 2 });
    expect(places(canadian("Winter Storm Warning", "eccc-BC/YT-1"), alert("Winter Storm Warning", ["NY"]))).toMatchObject({ codes: ["BC", "NY", "YT"], states: 0, provinces: 0 });
  });
});

describe("every warning in effect", () => {
  const tornado = alert("Tornado Warning");
  const squall = alert("Snow Squall Warning");
  const listed = [alert("Winter Storm Warning"), alert("Winter Storm Warning"), alert("Gale Warning"), alert("High Wind Watch"), alert("Gale Watch"), alert("Wind Advisory"), alert("Small Craft Advisory"), alert("Special Weather Statement"), alert("Marine Weather Statement"), alert("Evacuation Immediate")];

  it("the storms' have squares, the other warnings their groups, and the number is all of them", () => {
    const all = everything(lists({ warnings: [tornado, squall], listed }), NOW);
    expect(all.squares).toEqual([tornado]);
    expect(all.groups.map((g) => [g.event, g.warnings.length])).toEqual([["Snow Squall Warning", 1], ["Evacuation Immediate", 1], ["Winter Storm Warning", 2], ["Gale Warning", 1]]);
    expect([all.others, all.count, all.known]).toEqual([5, 6, "whole"]);
    expect(all.count).toBe(all.squares.length + all.groups.reduce((n, g) => n + g.warnings.length, 0));
    expect(all.also).toEqual({ watches: 2, advisories: 2, statements: 2 });
  });

  it("the storm-based list is the first to know of its kinds: one that's over there doesn't come back from the map's", () => {
    const over = alert("Severe Thunderstorm Warning");
    expect(everything(lists({ warnings: [tornado], listed: [over, tornado, ...listed] }), NOW).squares).toEqual([tornado]);
    expect(everything(lists({ warnings: [tornado], listed: [over, tornado] }), NOW).count).toBe(1);
  });

  it("leaves out outlooks, tests and other countries", () => {
    const others = [alert("Mesoscale Discussion", ["VA"], { source: "spc", category: "discussion" }), alert("Test"), alert("Wind Warning", ["VA"], { source: "dwd" })];
    expect(everything(lists({ listed: others }), NOW)).toMatchObject({ groups: [], count: 0, also: { watches: 0, advisories: 0, statements: 0 } });
  });

  it("Canada's are with them where they're in reach: its storms as squares, never twice", () => {
    const storm = canadian("Severe Thunderstorm Warning", "eccc-ON-1");
    const wind = canadian("Wind Warning", "eccc-NS-1");
    const canada = { alerts: [storm, wind, canadian("Special Weather Statement", "eccc-QC-1")], storms: [storm], known: true };
    const all = everything(lists({ canada, listed: [wind] }), NOW);
    expect(all).toMatchObject({ squares: [storm], others: 1, count: 2, also: { statements: 1 } });
    // Without its list nobody knows how many there are.
    expect(everything(lists({ canada: { ...canada, known: false } }), NOW).count).toBeNull();
  });

  it("gives no number unless it's all of them", () => {
    const count = (more: Partial<Lists>) => everything(lists({ warnings: [tornado], listed, ...more }), NOW).count;
    expect(count({})).toBe(5);
    for (const more of [
      { list: null },
      { list: list(null) },
      { list: list({ part: true }) },
      { list: list({ missing: ["Gale Warning"] } as never) },
      { nationalFailed: true },
      { warningsOld: true },
      { lacking: true },
      { national: { data: undefined } as never },
      { national: { data: { alerts: [], from: "iem" } } as never },
      { national: { data: { alerts: [], unread: 1 } } as never },
    ])
      expect(count(more), JSON.stringify(more)).toBeNull();
  });

  it("while only the part near the place is here, it isn't told as the country's", () => {
    const all = everything(lists({ warnings: [tornado], listed, list: list({ part: true }) }), NOW);
    expect(all).toMatchObject({ known: "loading", groups: [], others: 0, count: null, squares: [tornado] });
  });
});

describe("what is known of the hazard map's list", () => {
  it("tells whole, some, loading, failed and switched off apart", () => {
    expect(knownOf(list(), NOW)).toBe("whole");
    expect(knownOf(null, NOW)).toBe("off");
    expect(knownOf(list(null, { fetchStatus: "fetching" }), NOW)).toBe("loading");
    expect(knownOf(list(null, { isError: true, error: new Error("x"), errorUpdateCount: 1, failureCount: 2 }), NOW)).toBe("failed");
    expect(knownOf(list({ part: true }), NOW)).toBe("loading");
    // The weather service didn't answer, or not for all.
    expect(knownOf(list({ failed: ["nws"] }), NOW)).toBe("some");
    expect(knownOf(list({ missing: ["Gale Warning"] } as never), NOW)).toBe("some");
    // Another source's failure says nothing about the warnings.
    expect(knownOf(list({ failed: ["wpc"] }), NOW)).toBe("whole");
  });
  it("an old list is never whole, whichever clock says so", () => {
    expect(knownOf(list({}, { dataUpdatedAt: NOW - 60 * MIN }), NOW)).toBe("some");
    expect(knownOf(list({ asOf: NOW - 60 * MIN } as never), NOW)).toBe("some");
    expect(knownOf(list({ failed: ["nws"], kept: { nws: NOW - 60 * MIN } } as never), NOW)).toBe("some");
  });
});
