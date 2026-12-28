import { replaceEqualDeep } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertsUnknown, STALE_MS, clockOff, emergencyIn, inEffect, normalizeAlerts, type RawAlertFeature, newestHazards, normalizeAlert, sameHazards, withoutCopies } from "./alerts";
import { keepFailedSources } from "./hazards-kept";
import { joinHazards } from "./join-hazards";
import { hazardsIncomplete } from "./hazards-incomplete";
import { nearAlerts } from "./near-alerts";
import emergencies from "./alerting/emergency-checks.json";
import type { AlertSource, WeatherAlert } from "./api/types";
import { broadcastWarnings } from "./broadcast/warnings";
import type { HazardsResponse } from "./feeds/hazards";
import { alertsFor } from "./opening";

const future = new Date(Date.now() + 3600_000).toISOString();
const past = new Date(Date.now() - 3600_000).toISOString();

const feature = (event: string, params: Record<string, string[]>, extra: Partial<RawAlertFeature["properties"]> = {}): RawAlertFeature => ({
  geometry: { type: "Polygon", coordinates: [[[-97, 35], [-96, 35], [-96, 36], [-97, 35]]] },
  properties: {
    id: `urn:${event}:${Math.random()}`,
    event,
    sent: past,
    effective: past,
    expires: future,
    severity: "Severe",
    parameters: params,
    ...extra,
  },
});

describe("alerts", () => {
  it("keeps the start of one sent ahead of time, and only then", () => {
    const [ahead] = normalizeAlerts([feature("Winter Storm Warning", {}, { onset: future, ends: new Date(Date.now() + 7200_000).toISOString() })]);
    expect(ahead!.onset).toBe(future);
    const [begun] = normalizeAlerts([feature("Winter Storm Warning", {}, { onset: past })]);
    expect(begun).not.toHaveProperty("onset");
    expect(normalizeAlerts([feature("Winter Storm Warning", {}, { onset: null })])[0]).not.toHaveProperty("onset");
  });

  it("keeps the states of forecast zones, whose names come without", () => {
    const zones = { areaDesc: "Le Sueur; Rice; Blue Earth", geocode: { UGC: ["MNZ083", "MNZ084", "IAZ004"] } };
    expect(normalizeAlerts([feature("Blizzard Warning", {}, zones)])[0]!.states).toEqual(["MN", "IA"]);
    // Counties have it in the list already, and waters are in none.
    expect(normalizeAlerts([feature("Tornado Warning", {}, { areaDesc: "Kanawha, WV", geocode: { UGC: ["WVC039"] } })])[0]).not.toHaveProperty("states");
    expect(normalizeAlerts([feature("Gale Warning", {}, { areaDesc: "Coastal waters from Cape Fear to Little River Inlet out 20 nm", geocode: { UGC: ["AMZ252"] } })])[0]).not.toHaveProperty("states");
  });

  it("tags, ranks and drops expired alerts", () => {
    const out = normalizeAlerts([
      feature("Severe Thunderstorm Warning", { thunderstormDamageThreat: ["DESTRUCTIVE"], maxHailSize: ["2.75"] }),
      feature("Tornado Warning", {
        tornadoDetection: ["OBSERVED"],
        tornadoDamageThreat: ["CATASTROPHIC"],
        eventMotionDescription: ["2026-10-07T20:00:00-00:00...storm...225DEG...35KT...3521 9744"],
      }),
      feature("Tornado Warning", {}, { expires: past, ends: past }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]!.event).toBe("Tornado Warning");
    expect(out[0]!.tags).toEqual(["TORNADO EMERGENCY", "OBSERVED"]);
    expect(out[0]!.color).toBe("#ff0000");
    expect(out[0]!.motion?.headingDeg).toBe(45);
    expect(out[1]!.tags).toEqual(["DESTRUCTIVE"]);
    expect(out[1]!.hazards.maxHail).toBe("2.75");
  });

  it.each(emergencies.texts)("reads from the words whether it's an emergency: $from", ({ event, is, description, NWSheadline }) => {
    const [a] = normalizeAlerts([feature(event, { flashFloodDamageThreat: ["CONSIDERABLE"], ...(NWSheadline && { NWSheadline: [NWSheadline] }) }, { description: description ?? "Flash flooding is ongoing." })]);
    expect(a!.tags.filter((tag) => tag.endsWith("EMERGENCY"))).toEqual(is ? [is === "flood" ? "FLASH FLOOD EMERGENCY" : "TORNADO EMERGENCY"] : []);
  });

  it("doesn't keep a watch that became a warning, once the message that says so has run out", () => {
    // Boston, December 27 and 28, 2026: the weather service listed it for another day beside the warning.
    const soon = new Date(Date.now() + 5 * 60_000).toISOString();
    const watch = (id: string, action: string, expires: string) => feature("Coastal Flood Watch", { VTEC: [`/O.${action}.KBOX.CF.A.0006.261228T1700Z-261228T2300Z/`] }, { id, messageType: "Alert", expires, ends: future });
    expect(normalizeAlerts([watch("became a warning", "UPG", past), watch("just now", "UPG", soon), watch("goes on", "NEW", past)]).map((a) => a.id).sort()).toEqual(["goes on", "just now"]);
  });

  it("keeps the messages an update replaces, and never shows a cancellation as a warning", () => {
    const out = normalizeAlerts([
      feature("Tornado Warning", {}, { id: "urn:2", messageType: "Update", references: [{ identifier: "urn:1" }, {}] }),
      feature("Tornado Warning", {}, { id: "urn:3", messageType: "Cancel", references: [{ identifier: "urn:2" }] }),
      feature("Flood Warning", {}, { id: "urn:4", messageType: "Alert", references: null }),
    ]);
    expect(out.map((a) => a.id)).toEqual(["urn:2", "urn:4"]);
    expect(out[0]!.references).toEqual(["urn:1"]);
    expect(out[1]!.references).toBeUndefined();
  });
});

describe("normalizeAlert", () => {
  const [a, b] = normalizeAlerts([
    feature("Severe Thunderstorm Warning", { maxHailSize: ["Up to .75"], maxWindGust: ["60 MPH"] }, {
      id: "urn:9",
      sent: "2026-12-21T08:41:00-07:00",
      references: [
        { identifier: "urn:8", sent: "2026-12-21T08:31:00-07:00" },
        { identifier: "urn:7", sent: "2026-12-21T08:04:00-07:00" },
      ],
    }),
    feature("Snow Squall Warning", { maxHailSize: ["0.00"], maxWindGust: ["0 MPH"], eventMotionDescription: ["2026-12-21T19:25:00-00:00...storm...308DEG...28KT...41.19,-111.93 40.94,-112.22 40.7,-112.74"] }, { id: "urn:10" }),
  ]);

  it("reads the hail and wind tags as the NWS sends them, zero meaning none", () => {
    expect(a!.hazards).toMatchObject({ maxHail: "0.75", maxWind: "60 MPH" });
    expect(b!.hazards.maxHail).toBeUndefined();
    expect(b!.hazards.maxWind).toBeUndefined();
  });

  it("knows how long an updated warning has been out", () => {
    expect(a!.issued).toBe("2026-12-21T08:04:00-07:00");
    expect(b!.issued).toBeUndefined();
  });

  it("puts a statement for whole counties below the advisories, and one about a storm above them", () => {
    const [ice, flood, storm] = ["Special Weather Statement", "Flood Advisory", "Special Weather Statement"].map((event, i) => {
      const f = feature(event, {}, { id: `urn:s${i}`, severity: event === "Flood Advisory" ? "Minor" : "Moderate" });
      return normalizeAlert(i ? { ...f, geometry: { type: "Polygon", coordinates: [[[-81, 34], [-80, 34], [-80, 35], [-81, 34]]] } } : { ...f, geometry: null });
    });
    expect(ice!.rank).toBeLessThan(flood!.rank);
    expect(storm!.rank).toBeGreaterThan(flood!.rank);
  });

  it("puts a watch for later below the advisories, as the weather service does, until it's half a day away; never a storm's watch", () => {
    const rank = (event: string, severity: string, hours = 0) => normalizeAlert(feature(event, {}, { id: `urn:${event}${hours}`, severity, onset: new Date(Date.now() + hours * 3_600_000).toISOString() })).rank;
    for (const [advisory, watch] of [["Flood", "Flood"], ["Winter Weather", "Winter Storm"], ["Wind", "High Wind"], ["Coastal Flood", "Coastal Flood"], ["Frost", "Freeze"], ["Cold Weather", "Extreme Cold"], ["Heat", "Extreme Heat"], ["Small Craft", "Gale"]]) {
      const now = rank(`${advisory} Advisory`, "Minor");
      expect(now, advisory).toBeGreaterThan(rank(`${watch} Watch`, "Severe", 13));
      for (const hours of [-3, 0, 11]) expect(rank(`${watch} Watch`, "Severe", hours), `${watch} ${hours}`).toBeGreaterThan(now);
    }
    for (const watch of ["Tornado", "Severe Thunderstorm", "Flash Flood", "Tropical Storm", "Hurricane"]) expect(rank(`${watch} Watch`, "Severe", 40), watch).toBeGreaterThan(rank("Winter Weather Advisory", "Moderate"));
    expect(rank("Flood Watch", "Severe", 40)).toBeGreaterThan(rank("Coastal Flood Statement", "Minor"));
    const flash = feature("Flood Watch", {}, { id: "urn:flash", severity: "Severe", onset: new Date(Date.now() + 40 * 3_600_000).toISOString(), description: "* WHAT...Flash\nflooding caused by excessive rainfall is possible." });
    expect(normalizeAlert(flash).rank).toBeGreaterThan(rank("Winter Weather Advisory", "Moderate"));
  });

  it("follows the storm", () => {
    expect(b!.motion).toMatchObject({ headingDeg: 128, speedKt: 28, positions: [[-111.93, 41.19], [-112.22, 40.94], [-112.74, 40.7]] });
  });
});

describe("keepFailedSources", () => {
  const now = Date.UTC(2026, 11, 21, 18);
  const alert = (id: string, source: AlertSource, endsInMin = 60) => ({ id, source, event: "Wind Advisory", tags: [], rank: 1, expires: new Date(now + endsInMin * 60_000).toISOString(), ends: null }) as unknown as WeatherAlert;
  const answer = (alerts: WeatherAlert[], failed: AlertSource[] = []): HazardsResponse => ({ alerts, failed, updated: "" });
  const before = answer([alert("watch", "nws"), alert("over", "nws", -1), alert("md", "spc")]);

  it("keeps a failed source's polygons that haven't ended, and nothing of the others'", () => {
    const out = keepFailedSources(answer([alert("md2", "spc")], ["nws"]), before, now - 120_000, now);
    expect(out.alerts.map((a) => a.id).sort()).toEqual(["md2", "watch"]);
    expect(out.kept).toEqual({ nws: now - 120_000 });
    // It fails again: still counted from when they were loaded, and dropped after 15 minutes.
    expect(keepFailedSources(answer([], ["nws"]), out, now, now + 5 * 60_000).kept).toEqual({ nws: now - 120_000 });
    expect(keepFailedSources(answer([], ["nws"]), out, now, now + 14 * 60_000).alerts).toEqual([]);
  });

  it("one to take cover for stays until its own end, an hour at most when that can't be read or it's Germany's, and the list says how old it is", () => {
    const as = (a: WeatherAlert, more: Partial<WeatherAlert>) => ({ ...a, category: "warning", ...more }) as WeatherAlert;
    const had = answer([
      as(alert("tornado", "eccc", 200), { event: "Tornado Warning", severity: "Severe" }), as(alert("red", "eccc", 30), { event: "Rainfall Warning", severity: "Extreme" }), as(alert("orange", "eccc"), { event: "Snow Squall Warning", severity: "Severe" }),
      as(alert("endless", "eccc"), { event: "Tornado Warning", severity: "Severe", expires: "" }), as(alert("emergency", "nws"), { event: "Flash Flood Warning", tags: ["FLASH FLOOD EMERGENCY"], geometry: { type: "Polygon", coordinates: [] } }), as(alert("us", "nws"), { event: "Flood Warning", severity: "Extreme" }), as(alert("orkan", "dwd", 300), { event: "Extreme Windböen", severity: "Extreme" }),
    ]);
    const all = ["eccc", "nws", "dwd"] as AlertSource[];
    const loaded = now - 60_000;
    let list = had;
    const ids = (min: number) => {
      list = keepFailedSources(answer([], all), list, list === had ? loaded : now, now + min * 60_000);
      return list.alerts.map((a) => a.id).sort();
    };
    expect(ids(1)).toHaveLength(7);
    // The country's own list says of a storm's warning in the US when it's over.
    expect(ids(20)).toEqual(["endless", "orkan", "red", "tornado"]);
    expect(list.kept).toEqual({ eccc: loaded, dwd: loaded });
    expect(list.failed).toEqual(all);
    expect(ids(40)).toEqual(["endless", "orkan", "tornado"]);
    expect(ids(62)).toEqual(["tornado"]);
    // Over at its own end, and with a list that came again.
    expect(ids(201)).toEqual([]);
    expect(list.kept ?? {}).toEqual({});
    expect(keepFailedSources(answer([]), had, loaded, now + 20 * 60_000).alerts).toEqual([]);
  });

  it("counts from when our server really loaded a list, also once that fails, and still says that it may lack some", () => {
    const had = { ...answer([alert("squall", "eccc")]), read: { eccc: now - 4 * 60_000 }, unsure: true as const };
    const first = keepFailedSources(had, undefined, 0, now);
    expect(first.kept).toEqual({ eccc: now - 4 * 60_000 });
    const then = keepFailedSources(answer([], ["eccc"]), first, now, now + 5 * 60_000);
    expect(then).toMatchObject({ kept: { eccc: now - 4 * 60_000 }, unsure: true, alerts: [{ id: "squall" }] });
    expect(keepFailedSources(answer([], ["eccc"]), then, now + 5 * 60_000, now + 12 * 60_000).alerts).toEqual([]);
  });

  it("keeps exactly what an answer says it lacks, and not what was cancelled", () => {
    const had = answer([alert("a", "nws"), alert("cancelled", "nws")]);
    const all = keepFailedSources({ ...answer([alert("new", "nws")], ["nws"]), missing: ["a"] }, had, now, now);
    expect(all.alerts.map((a) => a.id).sort()).toEqual(["a", "new"]);
    expect(all).toMatchObject({ failed: [], missing: [] });
    const some = keepFailedSources({ ...answer([], ["nws"]), missing: ["a", "b"] }, had, now, now);
    expect(some.alerts.map((a) => a.id)).toEqual(["a"]);
    expect(some).toMatchObject({ failed: ["nws"], missing: ["b"] });
    // Then nothing can be loaded at all: what was there stays for a while, and it still says that something is missing.
    const after = keepFailedSources(answer([alert("a", "nws")], ["nws"]), some, now, now + 60_000);
    expect(after.alerts.map((a) => a.id)).toEqual(["a"]);
    expect(after).toMatchObject({ kept: { nws: now }, missing: ["b"] });
    expect(keepFailedSources(answer([], ["nws"]), after, now + 14 * 60_000, now + 16 * 60_000).alerts).toEqual([]);
  });

  it("counts the server's own old list from when that was loaded, not from when it arrived", () => {
    const asOf = now - 5 * 60_000;
    const old = keepFailedSources({ ...answer([alert("watch", "nws")]), read: { nws: asOf } }, before, now, now);
    expect(old).toMatchObject({ failed: [], kept: { nws: asOf } });
    expect(keepFailedSources({ ...answer([alert("watch", "nws")]), read: { nws: asOf } }, undefined, 0, now).kept).toEqual({ nws: asOf });
    const next = keepFailedSources(answer([], ["nws"]), old, now, now + 9 * 60_000);
    expect(next.alerts.map((a) => a.id)).toEqual(["watch"]);
    expect(next.kept).toEqual({ nws: asOf });
    expect(keepFailedSources(answer([], ["nws"]), next, now + 9 * 60_000, now + 10 * 60_000).alerts).toEqual([]);
    // Which shapes are missing is no less true of an old list.
    expect(keepFailedSources({ ...answer([], ["nws"]), missing: ["b"], read: { nws: asOf } }, before, now, now)).toMatchObject({ failed: ["nws"], missing: ["b"], kept: { nws: asOf } });
  });

  it("leaves a complete answer, or one with nothing before it, alone", () => {
    const next = answer([], ["nws"]);
    expect(keepFailedSources(next, undefined, 0, now)).toBe(next);
    const full = answer([]);
    expect(keepFailedSources(full, before, now, now)).toBe(full);
  });
});

describe("the hazard map's sources together", () => {
  const now = Date.UTC(2026, 11, 21, 18);
  const alert = (id: string, rank: number) => ({ id, rank }) as unknown as WeatherAlert;
  const q = { data: undefined as HazardsResponse | undefined, error: null, errorUpdateCount: 0, fetchStatus: "idle", dataUpdatedAt: 0 };
  const loaded = (alerts: WeatherAlert[], extra: Partial<HazardsResponse> = {}, at = now) => ({ ...q, data: { alerts, failed: [], updated: "", ...extra }, dataUpdatedAt: at });

  it("draws what is here without waiting for the rest", () => {
    const loading = { ...q, fetchStatus: "fetching" };
    expect(joinHazards([loading, loading]).data).toBeUndefined();
    const r = joinHazards([loaded([alert("tor", 90), alert("wind", 14)]), loaded([alert("md", 30)], {}, now - 5_000), loading]);
    expect(r.data!.alerts.map((a) => a.id)).toEqual(["tor", "md", "wind"]);
    expect(r.dataUpdatedAt).toBe(now - 5_000);
    expect(hazardsIncomplete(r, now)).toBe(false);
    expect(r.waiting).toBe(true); // too long, and the map says that something may be missing (useMapAlerts)
    expect(joinHazards([loaded([])]).waiting).toBe(false);
  });

  it("is the same answer as long as its parts are, and isn't gone over point by point", () => {
    const parts = [loaded([alert("tor", 90)]), loaded([alert("md", 30)])];
    const before = joinHazards(parts);
    expect(joinHazards(parts.map((p) => ({ ...p, fetchStatus: "fetching" }))).data).toBe(before.data);
    // React Query keeps what is alike of plain objects, and looks at every point of every shape for it.
    const next = joinHazards([loaded([alert("tor", 90)]), parts[1]!]);
    expect(next.data).not.toBe(before.data);
    expect(replaceEqualDeep(before, next).data).toBe(next.data);
  });

  it("says so while any of them is missing something", () => {
    const fine = loaded([alert("md", 30)]);
    expect(hazardsIncomplete(joinHazards([fine, { ...q, error: new Error("offline") }]), now)).toBe(true);
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { failed: ["dwd"] })]), now)).toBe(true);
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { failed: ["dwd"], kept: { dwd: now } })]), now)).toBe(false);
    // Kept or not, after ten minutes there's too much that may have changed.
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { failed: ["dwd"], kept: { dwd: now - 11 * 60_000 } })]), now)).toBe(true);
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { kept: { nws: now - 11 * 60_000 } })]), now)).toBe(true);
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { failed: ["nws"], missing: ["a"] })]), now)).toBe(true);
    expect(hazardsIncomplete(joinHazards([fine, loaded([], { failed: ["nws"], kept: { nws: now }, missing: ["a"] })]), now)).toBe(true);
  });
});

describe("alertsUnknown", () => {
  const now = Date.UTC(2026, 11, 21, 18);
  const q = { data: undefined as unknown, error: null as unknown, errorUpdateCount: 0, fetchStatus: "idle", dataUpdatedAt: 0 };
  const loaded = { ...q, data: { alerts: [] } };

  it("speaks up when alerts couldn't be loaded, or there's no connection to load them", () => {
    expect(alertsUnknown({ ...q, error: new Error("offline") }, now)).toBe(true);
    expect(alertsUnknown({ ...q, fetchStatus: "paused" }, now)).toBe(true);
    // Still loading isn't a failure, but trying again after one that failed is (the error is cleared meanwhile).
    expect(alertsUnknown({ ...q, fetchStatus: "fetching" }, now)).toBe(false);
    expect(alertsUnknown({ ...q, fetchStatus: "fetching", errorUpdateCount: 1 }, now)).toBe(true);
  });

  it("allows a failed refresh for two minutes: they're asked for every minute, and a warning may have come since", () => {
    const min = (n: number) => now - n * 60_000;
    for (const why of [{ error: new Error("busy") }, { failureCount: 2, fetchStatus: "fetching" }, { fetchStatus: "paused" }]) {
      expect(alertsUnknown({ ...loaded, ...why, dataUpdatedAt: min(1) }, now)).toBe(false);
      expect(alertsUnknown({ ...loaded, ...why, dataUpdatedAt: min(3) }, now)).toBe(true);
      // The hazard map's sources change more slowly.
      expect(alertsUnknown({ ...loaded, ...why, dataUpdatedAt: min(9) }, now, STALE_MS)).toBe(false);
      expect(alertsUnknown({ ...loaded, ...why, dataUpdatedAt: min(11) }, now, STALE_MS)).toBe(true);
    }
    // An old list that isn't failing (a tab just brought back) is about to refresh.
    expect(alertsUnknown({ ...loaded, dataUpdatedAt: now - 60 * 60_000 }, now)).toBe(false);
  });
});

describe("inEffect", () => {
  it("drops warnings that have ended, and hands back the same list when none have", () => {
    const now = Date.UTC(2026, 11, 21, 18);
    const at = (id: string, min: number | null) => ({ id, expires: min == null ? undefined : new Date(now + min * 60_000).toISOString() }) as unknown as WeatherAlert;
    const list = [at("a", 10), at("b", null)];
    expect(inEffect(list, now)).toBe(list);
    expect(inEffect([...list, at("c", -1)], now).map((a) => a.id)).toEqual(["a", "b"]);
  });
});

describe("clockOff", () => {
  const changed = "2026-05-20T21:00:00+00:00";
  const at = (min: number) => clockOff(changed, Date.parse(changed) + min * 60_000) / 60_000;

  it("takes a list that hasn't changed for a while for a quiet evening, and only more than that for a wrong clock", () => {
    expect([0, 7, 19, -19].map(at)).toEqual([0, 0, 0, 0]);
    expect([60, 24 * 60].map(at)).toEqual([-60, -24 * 60]);
    expect(clockOff(undefined, 1)).toBe(0);
    expect(clockOff("soon", 1)).toBe(0);
  });

  it("never ends a warning because of a time from the NWS that's ahead", () => {
    expect([-60, -24 * 60].map(at)).toEqual([0, 0]);
  });
});

describe("the hazard map's newest list", () => {
  const NOW = Date.UTC(2026, 11, 24, 6);
  const list = (ids: string[], min: number, extra: Partial<HazardsResponse> = {}): HazardsResponse => ({
    alerts: ids.map((id) => ({ id, rank: 1, sent: new Date(NOW - 60 * 60_000).toISOString(), ends: new Date(NOW + 3_600_000).toISOString() }) as unknown as HazardsResponse["alerts"][number]),
    updated: new Date(NOW + min * 60_000).toISOString(),
    failed: [],
    ...extra,
  });
  const made = (n: number, run = "a") => ({ made: { run, n } });
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => void vi.useRealTimers());

  it("goes by the server's own numbers, not by what its clock said", () => {
    const [first, second] = [list(["over"], 90, made(1)), list(["new"], -90, made(2))]; // its clock was put back in between
    expect(newestHazards(second, first)).toBe(second);
    expect(newestHazards(first, second)).toBe(second);
  });

  it("knows an answer of the server from before it was started anew", () => {
    const [before, after] = [list(["over"], -3, made(80, "a")), list(["new"], -1, made(1, "b"))];
    expect(newestHazards(after, before)).toBe(after);
    expect(newestHazards(before, after)).toBe(after);
  });

  it("takes a list with a message from after the page's own, whatever time it gives, and any list when the page's is minutes old", () => {
    const mine = list(["a"], -1, made(5, "a"));
    const later = list(["a"], -30, made(1, "b"));
    expect(newestHazards(later, mine)).toBe(mine);
    later.alerts.push({ ...later.alerts[0]!, id: "tornado", sent: new Date(NOW).toISOString() });
    expect(newestHazards(later, mine)).toBe(later);
    const old = list(["a"], -6, made(5, "a"));
    const wrong = list(["b"], -60, made(1, "b"));
    expect(newestHazards(wrong, old)).toBe(wrong);
  });

  it("takes what comes straight from the source", () => {
    const mine = list(["a"], 0, made(5));
    const direct = list(["b"], -2);
    expect(newestHazards(direct, mine)).toBe(direct);
    expect(newestHazards(direct, undefined)).toBe(direct);
  });

  it("remembers the later answer when it says the same as the one shown", () => {
    const shown = sameHazards(list(["a"], -3, made(5)), list(["a"], -1, made(7)));
    expect(shown.made?.n).toBe(7);
    expect(newestHazards(list(["a", "over"], -2, made(6)), shown)).toBe(shown);
  });
});

describe("a warning that one list has from the weather service and the other from the archive", () => {
  const area = { type: "Polygon" as const, coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36], [-98, 35]]] };
  const at = (min: number) => new Date(Date.UTC(2026, 11, 24, 12, min)).toISOString();
  const tornado = (id: string, sent: number, number = 45) =>
    ({ id, event: "Tornado Warning", tags: [], rank: 120, geometry: area, sent: at(sent), issued: at(0), expires: at(55), ends: at(55), headline: null, vtec: `/O.CON.KOUN.TO.W.00${number}.000000T0000Z-261224T1255Z/` }) as unknown as WeatherAlert;
  const place = { lat: 35.5, lon: -97.5 };
  const NOW = Date.parse(at(20));
  const [own, archived] = [{ ...tornado("urn:1", 10), sent: at(10).replace(":00.000", ":25.000") }, tornado("iem-1", 10)];

  it("is one warning everywhere, the weather service's", () => {
    expect(alertsFor(place, [own], [archived], NOW)).toEqual([own]);
    expect(broadcastWarnings([archived, own], NOW)).toEqual([own]);
    expect(nearAlerts([archived], [own], place, 100).map((n) => n.alert)).toEqual([own]);
  });
  it("isn't the place's any more when the archive's later message has left it, in every list alike", () => {
    const east = { ...tornado("iem-1", 15), geometry: { type: "Polygon" as const, coordinates: [[[-97.3, 35], [-97, 35], [-97, 36], [-97.3, 36], [-97.3, 35]]] } };
    expect(alertsFor(place, [own], [east], NOW)).toEqual([]);
    expect(nearAlerts([east], [own], place, 100).filter((n) => n.inside)).toEqual([]);
    expect(nearAlerts([east], [own], place, 100).map((n) => n.alert)).toEqual([east]);
  });
  it("is one also when it runs over New Year and only one copy says when it began", () => {
    const [before, after] = ["2026-12-31T23:40:00.000Z", "2027-01-01T00:10:00.000Z"];
    const on = { sent: after, expires: "2027-01-01T00:40:00.000Z", ends: "2027-01-01T00:40:00.000Z" };
    const [mine, theirs] = [{ ...tornado("urn:1", 0), ...on, issued: undefined }, { ...tornado("iem-1", 0), ...on, issued: before }] as WeatherAlert[];
    expect(withoutCopies([mine!, theirs!])).toEqual([mine]);
    expect(alertsFor(place, [mine!], [theirs!], Date.parse(after) + 60_000)).toEqual([mine]);
  });
  it("isn't one with last year's of the same number elsewhere, whichever list has which", () => {
    const far = { type: "Polygon" as const, coordinates: [[[-95, 35], [-94.5, 35], [-94.5, 35.5], [-95, 35.5], [-95, 35]]] };
    for (const [here, there] of [["urn:1", "iem-2"], ["iem-1", "urn:2"]] as const)
      for (const [sentHere, sentThere] of [[0, 15], [15, 0]] as const) {
        const [over, away] = [tornado(here, sentHere), { ...tornado(there, sentThere), geometry: far }];
        expect(withoutCopies([over, away])).toEqual([over, away]);
        expect(alertsFor(place, [], [away, over], NOW)).toEqual([over]);
        expect(nearAlerts([away, over], [], place, 100).map((n) => n.alert)).toEqual([over]);
        expect(broadcastWarnings([over, away], NOW)).toHaveLength(2);
      }
  });
  it("is one also when the later outline is a small part of the first, or one copy has none", () => {
    const small = { ...tornado("iem-1", 15), geometry: { type: "Polygon" as const, coordinates: [[[-97.6, 35.4], [-97.4, 35.4], [-97.4, 35.6], [-97.6, 35.6], [-97.6, 35.4]]] } };
    expect(withoutCopies([own, small])).toEqual([small]);
    expect(withoutCopies([{ ...own, geometry: null }, archived])).toHaveLength(1);
  });
  it("is the archive's when that is of a later message, and another warning stays another", () => {
    const [later, other] = [tornado("iem-1", 15), tornado("iem-2", 10, 46)];
    expect(alertsFor(place, [own], [later], NOW)).toEqual([later]);
    expect(withoutCopies([own, other, archived])).toEqual([own, other]);
    const live = [own, tornado("urn:2", 12)];
    expect(withoutCopies(live)).toBe(live);
  });
});

// On Android tellsADeclaredEmergencyFromOneThatIsNamedOrMayStillCome in WarningRulesTest.java.
describe.each([["TORNADO", "Tornado Warning", "tornadoDamageThreat", "tornado"], ["FLASH FLOOD", "Flash Flood Warning", "flashFloodDamageThreat", "flood"]] as const)("a %s emergency", (kind, event, tag, key) => {
  const read = (description: string, params = {}) => normalizeAlerts([feature(event, params, { description })])[0]!;

  it.each(["A KIND\nEMERGENCY may be issued.", "A KIND emergency will be issued if breach is imminent.", "a KIND emergency might be declared", "a KIND emergency could be needed", "a KIND emergency would follow", "may need a KIND Emergency to\nfollow up", "Heavy rain."])("is none while it may still come: %s", (words) => {
    const says = words.replace("KIND", kind);
    expect(emergencyIn(event, {}, says)[key]).toBeNull();
    expect(read(says).tags).toEqual([]);
    // The tag always counts.
    expect(emergencyIn(event, { [key]: "CATASTROPHIC" }, says)[key]).toBe("declared");
    expect(read(says, { [tag]: ["CATASTROPHIC"] })).toMatchObject({ tags: [`${kind} EMERGENCY`] });
  });

  it.each(["Notably, a KIND emergency remains in effect for Jackson County", "A KIND EMERGENCY REMAINS IN EFFECT UNTIL 445 PM CDT", "KIND EMERGENCY CONTINUES FOR NORMAN", "a KIND emergency mayhem", "The KIND emergency will remain in effect until 6 PM", "The KIND emergency will\ncontinue", "The KIND emergency will be extended", "A KIND emergency may be issued. The KIND emergency goes on."])("is only named: %s", (words) => {
    expect(read(words.replaceAll("KIND", kind))).toMatchObject({ tags: [`${kind} EMERGENCY`], onlyNamed: [`${kind} EMERGENCY`] });
  });

  it.each(["...KIND EMERGENCY FOR ROSWELL...", "This is a KIND\nEMERGENCY for Roswell", "At 605 PM EDT, KIND EMERGENCY FOR SOUTH SHORE AREA."])("is declared: %s", (words) => {
    const a = read(words.replace("KIND", kind));
    expect(a.tags).toEqual([`${kind} EMERGENCY`]);
    expect(a).not.toHaveProperty("onlyNamed");
  });

  it("is none any more once it's over, though it was announced", () => {
    expect(read(`...${kind} EMERGENCY FOR HAYWOOD COUNTY HAS ENDED...`).tags).toEqual([]);
  });

  it("is declared by the headline", () => {
    expect(read("", { NWSheadline: [`${kind} EMERGENCY FOR ROSWELL`] }).tags).toEqual([`${kind} EMERGENCY`]);
  });
});
