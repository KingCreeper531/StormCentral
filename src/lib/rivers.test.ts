import { afterEach, describe, expect, it, vi } from "vitest";
import { alertMeaning } from "./alert-meaning";
import { floodMeaning, loadRivers, withRiver } from "./flood-part";
import "./i18n/all";
import { translator } from "./i18n/core";
import { alertRow, byUrgency, warningName } from "./opening";
import { normalizeAlert } from "./alerts";
import list from "./river-checks.json";
import { floodLead, floodOf, riverOf } from "./rivers";
import { UNIT_PRESETS } from "./weather/units";

const NOW = Date.parse("2026-12-25T11:00:00Z");
const flood = (where: string, level = "Minor", more: object = {}) =>
  normalizeAlert({
    geometry: null,
    properties: { id: where, event: "Flood Warning", severity: "Severe", sent: "2026-12-25T05:10:00-05:00", expires: "2026-12-25T17:30:00-05:00", description: `* WHAT...${level} flooding is forecast.\n\n* WHERE...${where}.`, ...more },
  } as Parameters<typeof normalizeAlert>[0]);

it("major flooding stands before every watch, moderate before minor", () => {
  const watch = (event: string) => normalizeAlert({ geometry: null, properties: { id: event, event, severity: "Extreme", sent: "2026-12-25T06:00:00-05:00", expires: "2026-12-25T17:30:00-05:00" } } as Parameters<typeof normalizeAlert>[0]);
  const all = [watch("Tornado Watch"), watch("Flood Watch"), flood("Passaic River at Chatham"), flood("Passaic River above Singac", "Moderate"), flood("Passaic River at Pine Brook", "Major")].sort(byUrgency);
  expect(all.map((a) => riverOf(a)?.spot?.place ?? a.event)).toEqual(["Pine Brook", "Tornado Watch", "Singac", "Chatham", "Flood Watch"]);
  // With the strongest look of its row, and never red: it isn't a warning to act on this minute.
  const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW };
  expect(all.map((a) => alertRow(a, say).level)).toEqual(["orange", null, null, null, null]);
});

describe("a flood warning's river (Android runs the same list: RiversTest.java)", () => {
  it.each(list.checks)("$about", (c) => {
    expect(floodLead(c, Date.parse(c.now), translator("en"))).toBe(c.en);
    expect(floodLead(c, Date.parse(c.now), translator("es"))).toBe(c.es);
  });
  it("isn't guessed", () => {
    for (const where of ["Portions of central New Jersey, including the following counties: Morris, Passaic", "Passaic River at Pine Brook...Ramapo River near Mahwah", "Low-lying areas", "PASSAIC RIVER AT PINE BROOK", ""]) expect(riverOf(flood(where)), where).toBeNull();
    // Another kind of alert keeps its name, whatever it says.
    expect(riverOf({ ...flood("Passaic River at Pine Brook"), event: "Flash Flood Warning" })).toBeNull();
  });
  it("goes by what is there or forecast, never by the floods an impact line compares with", () => {
    expect(floodOf({ ...flood("Trinity River at Liberty"), description: "* WHAT...Minor flooding is occurring.\n\n* IMPACTS...At 28.0 feet, Major flooding begins." })).toMatchObject({ level: 1, now: 1 });
    expect(floodOf({ ...flood("Trinity River at Liberty"), description: "* WHAT...Flooding caused by excessive rainfall is expected." })).toBeNull();
  });
});

describe("the page's names for floods", () => {
  const en = translator("en");
  afterEach(() => vi.useRealTimers());
  it("are the plain ones until the code that reads them is here", async () => {
    const a = flood("Passaic River at Pine Brook", "Major");
    expect(withRiver("Flood Warning", a, en)).toBe("Flood Warning");
    expect(floodMeaning(a, NOW, en)).toBeNull();
    expect(alertMeaning(a, NOW, en)).toBe("Flooding now or soon");
    await loadRivers();
    expect(warningName(a, en)).toBe("Major flooding forecast: Passaic River at Pine Brook");
    expect(warningName(a, translator("es"))).toBe("Pronóstico de inundación mayor: Passaic River en Pine Brook");
    expect(alertMeaning(a, NOW, en)).toBe("Flood Warning. Many buildings and roads can be under water.");
    // Without its text, or for a river it can't name, as before.
    expect(warningName({ event: "Flood Warning", tags: [] }, en)).toBe("Flood Warning");
    expect(alertMeaning({ event: "Flood Warning" }, NOW, en)).toBe("Flooding now or soon");
    expect(warningName({ event: "Tornado Warning", tags: [], description: a.description }, en)).toBe("Tornado Warning");
  });
  it("stand in the order of how bad they get, not of which came last", () => {
    const worst = [flood("Passaic River at Chatham", "Minor", { sent: "2026-12-25T06:00:00-05:00" }), flood("Passaic River above Singac", "Moderate"), flood("Passaic River at Pine Brook", "Major", { sent: "2026-12-25T04:00:00-05:00" })].sort(byUrgency);
    expect(worst.map((a) => riverOf(a)!.spot!.place)).toEqual(["Pine Brook", "Singac", "Chatham"]);
  });
});
