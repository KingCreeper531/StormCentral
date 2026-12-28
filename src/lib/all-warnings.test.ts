import { describe, expect, it } from "vitest";
import { codesOf, everything, folded, inGroups, inOrange, knownOf, placesOf, startLater } from "./all-warnings";
import { alertCategory, baseRank, hazardColor, inNationalList } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { canadaAdvice, canadaRank } from "./canada-advice";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const MIN = 60_000;
let ids = 0;
const place = { VA: [37.5, -78.5], MD: [39.4, -76.8], NY: [42.8, -75.5], PR: [18.2, -66.4], DC: [38.9, -77.02], off: [39.2, -73.2] } as const;
/** A warning of the weather service's in these places. */
function alert(event: string, where: (keyof typeof place)[] = ["VA"], more: Partial<WeatherAlert> = {}): WeatherAlert {
  const coordinates = where.map((w) => {
    const [lat, lon] = place[w];
    const d = w === "DC" ? 0.02 : 0.2;
    return [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];
  });
  return { id: `a${ids++}`, event, headline: null, severity: "Severe", sent: "2026-12-28T06:00:00Z", expires: "2026-12-28T20:00:00Z", ends: "2026-12-28T23:00:00Z", areaDesc: "", description: "", tags: [], hazards: {}, color: hazardColor(event), category: alertCategory(event), geometry: { type: "MultiPolygon", coordinates }, rank: baseRank(event), ...more } as unknown as WeatherAlert;
}
const canadian = (event: string, id: string, more: Partial<WeatherAlert> = {}) => alert(event, ["NY"], { id, source: "eccc", severity: "Moderate", ...more });

type Lists = Parameters<typeof everything>[0];
type Answer = NonNullable<NonNullable<Lists["list"]>["data"]>["answers"][number];
/** The hazard map's list, whole and new unless told otherwise. */
const list = (answer: Partial<Answer> | null = {}, query: object = {}) => {
  const data = answer && { alerts: [], updated: "", failed: [], ...answer };
  return { data: data ? { ...data, answers: [data] } : undefined, sources: [{ data, dataUpdatedAt: data ? NOW - MIN : 0, isError: false, error: null, errorUpdateCount: 0, failureCount: 0, fetchStatus: "idle", ...query }] } as unknown as Lists["list"];
};
/** `made`: how many minutes ago the storms' list was, and null when it can't say that one is over (hooks/use-map-alerts, whose own rule is in components/radar/warnings-tab.test). */
const lists = ({ warnings = [], made = 1, ...more }: Partial<Lists> & { made?: number | null } = {}): Lists => ({
  national: { data: { alerts: [], updated: "" } } as unknown as Lists["national"], warnings, holding: warnings, noOutline: [], lacking: false, canada: null, listed: [], list: list(),
  isOver: made == null ? undefined : (a) => inNationalList(a) && a.event.endsWith("Warning") && Date.parse(a.sent) <= NOW - made * MIN && !warnings.includes(a),
  ...more,
});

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
    const [first, second] = inGroups([alert("Blizzard Warning"), alert("Flood Warning"), worst]);
    expect([first!.event, second!.event]).toEqual(["Flood Warning", "Blizzard Warning"]);
    // And stands first in it: its color is the group's.
    expect(first!.warnings[0]).toBe(worst);
  });

  it("orders for the people there come right after a storm surge, and before a boat's warning", () => {
    const kinds = ["Special Marine Warning", "Blizzard Warning", "Snow Squall Warning", "Civil Emergency Message", "Storm Surge Warning", "911 Telephone Outage", "Dust Storm Warning", "Shelter In Place Warning", "Local Area Emergency", "Hurricane Warning"];
    const order = inGroups(kinds.map((event) => alert(event))).map((g) => g.event);
    expect(order.slice(0, 2)).toEqual(["Hurricane Warning", "Storm Surge Warning"]);
    expect(order.slice(2, 6).sort()).toEqual(["911 Telephone Outage", "Civil Emergency Message", "Local Area Emergency", "Shelter In Place Warning"]);
    expect(order.slice(6)).toEqual(["Snow Squall Warning", "Dust Storm Warning", "Special Marine Warning", "Blizzard Warning"]);
  });

  it("extreme cold stands beside extreme heat, not under the high surf", () => {
    const order = inGroups(["High Surf Warning", "Coastal Flood Warning", "Extreme Cold Warning", "Red Flag Warning", "Extreme Heat Warning", "Wind Chill Warning"].map((event) => alert(event))).map((g) => g.event);
    expect(order.slice(0, 3).sort()).toEqual(["Extreme Cold Warning", "Extreme Heat Warning", "Wind Chill Warning"]);
  });

  it("an earthquake comes before snow that lasts for hours, and a tropical storm before fire weather", () => {
    const order = inGroups(["Avalanche Warning", "Lake Effect Snow Warning", "Red Flag Warning", "Earthquake Warning", "Tropical Storm Warning", "High Wind Warning", "Flood Warning"].map((event) => alert(event))).map((g) => g.event);
    expect(order).toEqual(["Flood Warning", "High Wind Warning", "Tropical Storm Warning", "Red Flag Warning", "Earthquake Warning", "Lake Effect Snow Warning", "Avalanche Warning"]);
  });

  it("Canada's orange one leads its kind, and is told", () => {
    const snow = (id: string, severity: string) => canadian("Snowfall Warning", id, { severity, advice: canadaAdvice("Snowfall Warning", "warning", severity), rank: canadaRank("Snowfall Warning", "warning", severity, 32) } as Partial<WeatherAlert>);
    const [yellow, orange] = [snow("eccc-ON-1", "Moderate"), snow("eccc-ON-2", "Severe")];
    const [group] = inGroups([yellow, orange, yellow]);
    expect(group!.warnings[0]).toBe(orange);
    expect(inOrange(group!)).toBe(1);
  });

  it("tells how many haven't begun", () => {
    const [group] = inGroups([alert("Coastal Flood Warning", ["NY"], { onset: "2026-12-28T23:00:00Z", ends: "2026-12-29T09:00:00Z" }), alert("Coastal Flood Warning", ["MD"])]);
    expect(startLater(group!, NOW)).toBe(1);
  });
});

describe("messages for the same waters", () => {
  const at = (hours: number) => new Date(Date.parse("2026-12-28T00:00:00Z") + hours * 60 * MIN).toISOString();
  const gale = (sent: number, onset: number | null, ends: number, more: Partial<WeatherAlert> = {}) => alert("Gale Warning", ["off"], { sent: at(sent), ...(onset != null && { onset: at(onset) }), expires: at(ends), ends: at(ends), ...more });

  it("are one row, the newest message, from when the first of them begins to when the last one ends", () => {
    const [old, later, newest] = [gale(-40, null, 24), gale(-20, 6, 24), gale(-2, 18, 30)];
    const rows = folded([newest, old, later]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: newest.id, sent: newest.sent, ends: at(30) });
    // It has begun: the newest alone would say that it hasn't.
    expect(startLater({ event: "Gale Warning", warnings: rows, sea: true }, NOW)).toBe(0);
    expect(startLater({ event: "Gale Warning", warnings: [newest], sea: true }, NOW)).toBe(1);
    expect(everything(lists({ listed: [old, later, newest] }), NOW)).toMatchObject({ others: 1, count: 1 });
  });
  it("whose times don't touch are two, and so is another kind, another area, one whose times can't be read", () => {
    expect(folded([gale(-20, null, 18), gale(-2, 30, 40)])).toHaveLength(2);
    expect(folded([gale(-20, null, 18), gale(-2, 18, 40)])).toHaveLength(1);
    expect(folded([gale(-20, null, 18), { ...gale(-2, 6, 40), event: "Storm Warning" }])).toHaveLength(2);
    expect(folded([gale(-20, null, 18), { ...gale(-2, 6, 40), geometry: alert("Gale Warning", ["off", "NY"]).geometry }])).toHaveLength(2);
    expect(folded([gale(-20, null, 18), gale(-2, null, 18, { onset: "soon" })])).toHaveLength(2);
    expect(folded([gale(-20, null, 18, { geometry: null }), gale(-2, 6, 18, { geometry: null })])).toHaveLength(2);
  });
  it("are known by their areas in any order", () => {
    const [ab, ba] = [alert("Gale Warning", ["off", "MD"]), alert("Gale Warning", ["MD", "off"], { sent: "2026-12-28T08:00:00Z" })];
    expect(folded([ab, ba]).map((a) => a.id)).toEqual([ba.id]);
  });
  it("are known by them wherever each outline begins: another file has it from another corner on", () => {
    const [one, two] = [gale(-20, null, 24), gale(-2, 6, 24)];
    const from = (g: WeatherAlert["geometry"], n: number) => {
      const ring = (r: number[][]) => [...r.slice(n), ...r.slice(1, n + 1)];
      return (g!.type === "Polygon" ? { ...g, coordinates: (g!.coordinates as number[][][]).map(ring) } : { ...g, coordinates: (g!.coordinates as number[][][][]).map((p) => p.map(ring)) }) as WeatherAlert["geometry"];
    };
    const turned = { ...two, geometry: from(two.geometry, 2) };
    expect(turned.geometry).not.toEqual(two.geometry);
    expect(folded([one, turned])).toHaveLength(1);
  });
  it("are the gravest one where its tags say so, not the newest", () => {
    const [grave, newest] = [gale(-20, 6, 24, { tags: ["CONSIDERABLE"] }), gale(-2, 6, 30)];
    for (const both of [[grave, newest], [newest, grave]]) expect(folded(both)).toMatchObject([{ id: grave.id, tags: ["CONSIDERABLE"], ends: at(30) }]);
    const worse = gale(-30, 6, 24, { tags: ["PDS"] });
    expect(folded([grave, worse, newest]).map((a) => a.id)).toEqual([worse.id]);
  });
  it("never two for one county on land, nor what calls for haste: each is there, and counts", () => {
    for (const event of ["Evacuation Immediate", "Civil Emergency Message", "Local Area Emergency", "911 Telephone Outage", "Tsunami Warning", "Flood Warning", "Winter Storm Warning"]) {
      const two = [alert(event), alert(event, ["VA"], { sent: "2026-12-28T08:00:00Z" })];
      expect(folded(two), event).toEqual(two);
      const all = everything(lists({ listed: two }), NOW);
      expect([...all.squares, ...all.groups.flatMap((g) => g.warnings)].map((a) => a.id).sort(), event).toEqual(two.map((a) => a.id).sort());
      expect(all.count, event).toBe(2);
    }
    // (A storm at sea is in the storms' list as well, which says when it's over.)
    expect(folded([alert("Special Marine Warning"), alert("Special Marine Warning")])).toHaveLength(2);
    // Two messages about two dams above one county: the newer one isn't the whole story.
    const [dam, rain] = [alert("Flood Warning", ["VA"], { tags: ["PDS"] }), alert("Flood Warning", ["VA"], { sent: "2026-12-28T08:00:00Z" })];
    expect(everything(lists({ listed: [rain, dam] }), NOW)).toMatchObject({ squares: [dam], others: 1, count: 2 });
  });
  it("one alone, and the storms' squares, stay as they are", () => {
    const one = gale(-2, 6, 18);
    expect(folded([one])[0]).toBe(one);
    const storms = [alert("Severe Thunderstorm Warning"), alert("Severe Thunderstorm Warning")];
    expect(everything(lists({ warnings: storms }), NOW)).toMatchObject({ squares: storms, count: 2 });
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
  const listed = [alert("Winter Storm Warning"), alert("Winter Storm Warning", ["NY"]), alert("Gale Warning"), alert("High Wind Watch"), alert("Gale Watch"), alert("Wind Advisory"), alert("Small Craft Advisory"), alert("Special Weather Statement"), alert("Marine Weather Statement"), alert("Evacuation Immediate")];

  it("the storms' have squares, the other warnings their groups, and the number is all of them", () => {
    const all = everything(lists({ warnings: [tornado, squall], listed }), NOW);
    expect(all.squares.map((a) => a.event)).toEqual(["Tornado Warning", "Evacuation Immediate"]);
    expect(all.groups.map((g) => [g.event, g.warnings.length])).toEqual([["Snow Squall Warning", 1], ["Winter Storm Warning", 2], ["Gale Warning", 1]]);
    expect([all.others, all.count, all.known]).toEqual([4, 6, "whole"]);
    expect(all.count).toBe(all.squares.length + all.groups.reduce((n, g) => n + g.warnings.length, 0));
    expect(all.also).toEqual({ watches: 2, advisories: 2, statements: 2, notices: 0 });
  });

  describe("a storm's warning that only the hazard map's list has", () => {
    const sent = (ago: number, event = "Tornado Warning") => alert(event, ["MD"], { sent: new Date(NOW - ago * MIN).toISOString() });
    const of = (more: Parameters<typeof lists>[0]) => everything(lists({ listed: [...listed, sent(2)], ...more }), NOW);

    it("is over when the storms' list was made since and lacks it", () => {
      expect(of({})).toMatchObject({ storms: false, behind: false, count: 4 });
      expect(of({ warnings: [tornado] })).toMatchObject({ storms: true, behind: false, count: 5 });
    });
    it("else has its square, and there's no number while the two lists disagree", () => {
      // Made before it was sent, or not able to tell.
      for (const made of [3, null]) {
        const all = of({ made });
        expect(all.squares.map((a) => a.event)).toEqual(["Tornado Warning", "Evacuation Immediate"]);
        expect(all).toMatchObject({ storms: true, behind: true, count: null });
        expect(all.groups.some((g) => g.event === "Tornado Warning")).toBe(false);
      }
      // Without any list of the storms': then that is what's said, not that it's behind.
      expect(of({ made: null, national: { data: undefined } as never })).toMatchObject({ storms: true, behind: false, count: null });
    });
    it("stands with the others by its danger, once", () => {
      const storms = [alert("Severe Thunderstorm Warning"), alert("Flash Flood Warning")];
      const all = of({ made: 3, warnings: storms, listed: [sent(2), storms[0]!] });
      expect(all.squares.map((a) => a.event)).toEqual(["Tornado Warning", "Flash Flood Warning", "Severe Thunderstorm Warning"]);
    });
    it("shows from the part near the place already, before the rest is here", () => {
      expect(of({ made: 3, list: list({ part: true }) })).toMatchObject({ squares: [{ event: "Tornado Warning" }], groups: [], known: "loading" });
    });
    it("no number either for a kind without a square, or for one that only the place's own list names", () => {
      expect(everything(lists({ made: 3, listed: [sent(2, "Snow Squall Warning")] }), NOW)).toMatchObject({ storms: false, behind: true, others: 1, count: null });
      expect(everything(lists({ holding: [tornado] }), NOW)).toMatchObject({ squares: [tornado], behind: true, count: null });
    });
    it("isn't there twice when the archive stands in, which gives it an id of its own", () => {
      const theirs = { ...sent(2), id: "iem-OUN-TO.W-2026-45" };
      const beside = alert("Tornado Warning", ["VA"], { sent: sent(2).sent });
      expect(of({ made: null, warnings: [theirs], listed: [sent(2), beside] }).squares.map((a) => a.id).sort()).toEqual([beside.id, theirs.id].sort());
    });
  });

  it("a tsunami, an order to leave and an emergency have squares right after the tornadoes, not a row under forty storms", () => {
    const storms = [alert("Severe Thunderstorm Warning"), alert("Flash Flood Warning"), alert("Extreme Wind Warning"), tornado];
    const dam = alert("Dam Break Emergency", ["NY"]);
    const all = everything(lists({ warnings: storms, listed: [dam, alert("Tsunami Warning"), alert("Winter Storm Warning"), alert("Evacuation Immediate")] }), NOW);
    expect(all.squares.map((a) => a.event).slice(0, 2)).toEqual(["Tornado Warning", "Extreme Wind Warning"]);
    expect(all.squares.map((a) => a.event).slice(2, 5).sort()).toEqual(["Dam Break Emergency", "Evacuation Immediate", "Tsunami Warning"]);
    expect(all.squares.map((a) => a.event).slice(5)).toEqual(["Flash Flood Warning", "Severe Thunderstorm Warning"]);
    expect(all).toMatchObject({ others: 1, count: 8 });
    // Of the storms' that says nothing.
    expect(everything(lists({ listed: [alert("Tsunami Warning")] }), NOW)).toMatchObject({ storms: false, count: 1 });
  });

  it("word of a missing child isn't a weather warning: it isn't in the number", () => {
    expect(everything(lists({ listed: [alert("Child Abduction Emergency"), alert("Blue Alert"), alert("911 Telephone Outage")] }), NOW)).toMatchObject({ groups: [{ event: "911 Telephone Outage" }], count: 1, also: { notices: 2, statements: 0 } });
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
      { lacking: true },
      { isOver: undefined },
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
