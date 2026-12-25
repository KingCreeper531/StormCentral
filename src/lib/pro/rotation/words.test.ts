import { describe, expect, it } from "vitest";
import { beamAt, FT_PER_KM, KM_PER_MILE } from "./beam";
import { beamWords, leadingWarning, MOSTLY, NOT_SAFE, say, SHELTER, SHELTER_INSIDE, shelterLine, stateOf, tornadoBy, type Facts } from "./words";

const calm: Facts = { ageMin: 0.3, found: true, scanMin: 0.3, debris: false, warning: null };
const all = (f: Facts) => { const s = say(f); return [s.shelter ?? "", s.title, ...s.lines].join(" "); };

describe("the word tornado", () => {
  it("isn't said of rotation alone, however new it is", () => {
    expect(tornadoBy(calm)).toBeNull();
    expect(say(calm).title).toBe("Rotation in the storm");
    expect(all(calm)).toContain("The radar sees rotation, not a tornado.");
  });
  it("isn't said because a warning calls one possible or radar indicated", () => {
    for (const tag of ["RADAR INDICATED", "POSSIBLE", null]) {
      expect(tornadoBy({ ...calm, warning: { tag, source: "Radar indicated rotation." } })).toBeNull();
      expect(say({ ...calm, warning: { tag } }).title).toBe("Rotation in the storm");
    }
  });
  it("is said when the warning says observed, and says who says so", () => {
    const f = { ...calm, warning: { tag: "OBSERVED", source: "Weather spotters confirmed tornado." } };
    expect(tornadoBy(f)).toBe("warning");
    expect(say(f).title).toBe("Tornado, says the National Weather Service");
    expect(all(f)).toContain("a tornado was observed");
  });
  it("is said when the warning says radar confirmed", () => {
    const f = { ...calm, warning: { tag: "OBSERVED", source: "Radar confirmed tornado." } };
    expect(all(f)).toContain("radar confirmed a tornado");
  });
  it("goes by the warning that confirms it when two hold the place, else by the newest", () => {
    const [seen, may, old] = [{ tag: "OBSERVED" }, { tag: "RADAR INDICATED" }, { tag: null }];
    expect(leadingWarning([may, seen])).toBe(seen);
    expect(leadingWarning([may, old])).toBe(may);
    expect(leadingWarning([])).toBeNull();
  });
  it("isn't said of a wording that denies it", () => {
    expect(tornadoBy({ ...calm, warning: { tag: "RADAR INDICATED", source: "Not a confirmed tornado." } })).toBeNull();
  });
  it("comes with the debris sign only as likely damage, and only from the newest scan", () => {
    expect(tornadoBy({ ...calm, debris: true })).toBe("debris");
    expect(say({ ...calm, debris: true }).title).toBe("Rotation with a debris sign");
    expect(all({ ...calm, debris: true })).toContain("It may not be on the ground now.");
    expect(tornadoBy({ ...calm, debris: true, found: false })).toBeNull();
    expect(tornadoBy({ ...calm, debris: true, scanMin: 7, ageMin: 7 })).toBeNull();
  });
});

describe("how old it is", () => {
  it("tells measured from worked out", () => {
    expect(stateOf(calm)).toBe("measured");
    expect(stateOf({ ...calm, ageMin: 3, scanMin: 3 })).toBe("worked out");
    expect(all({ ...calm, ageMin: 3, scanMin: 3 })).toContain("worked out, not measured");
  });
  it("calls it old after 6 minutes and draws nothing after 15", () => {
    expect(stateOf({ ...calm, ageMin: 6, scanMin: 6 })).toBe("worked out");
    expect(stateOf({ ...calm, ageMin: 6.1, scanMin: 6.1 })).toBe("old");
    expect(all({ ...calm, ageMin: 9, scanMin: 9 })).toContain("Old: the beam last passed it 9 minutes ago");
    expect(stateOf({ ...calm, ageMin: 15.1, scanMin: 1, found: false })).toBe("gone");
  });
  it("says when the newest scan didn't find it", () => {
    expect(all({ ...calm, ageMin: 4, found: false })).toContain("The newest scan didn't find it again.");
  });
});

describe("nothing found", () => {
  it("never means nothing is there", () => {
    for (const f of [{ ...calm, ageMin: null, found: false }, { ...calm, scanMin: null, ageMin: null, found: false }, { ...calm, scanMin: 40, ageMin: 40 }, { ...calm, ageMin: 20, found: false }]) expect(all(f)).toContain("That doesn't mean nothing is there.");
  });
  it("tells no data from no rotation", () => {
    expect(say({ ...calm, scanMin: null, ageMin: null, found: false }).title).toBe("No radar data");
    expect(say({ ...calm, scanMin: 40, ageMin: 40 }).title).toBe("No radar data");
    expect(say({ ...calm, ageMin: null, found: false }).title).toBe("No rotation found");
  });
});

describe("safety", () => {
  it("says take shelter in every warning, whatever the radar shows", () => {
    for (const tag of ["RADAR INDICATED", "OBSERVED", null])
      for (const f of [calm, { ...calm, found: false, ageMin: null }, { ...calm, scanMin: null, ageMin: null }]) expect(say({ ...f, warning: { tag } }).shelter).toBe(SHELTER);
    expect(say(calm).shelter).toBeNull();
  });
  it("tells people inside any warning on the map, also when no rotation was found or it is elsewhere", () => {
    expect(shelterLine(true, 1)).toEqual({ text: SHELTER, warned: true });
    expect(shelterLine(false, 2)).toEqual({ text: SHELTER_INSIDE, warned: true });
    expect(shelterLine(false, 0).text).toContain("doesn't make it safe");
    expect(shelterLine(false, undefined).text).toContain("couldn't be read");
  });
  it("says so when the warnings couldn't be read", () => {
    expect(all({ ...calm, warning: undefined })).toContain("couldn't be read");
  });
  it("never says that the area is safe outside", () => {
    expect(NOT_SAFE).toMatch(/isn't a safe place/);
    expect(MOSTLY).toMatch(/without strong rotation/);
  });
});

describe("the beam", () => {
  it("gets wider and higher with distance", () => {
    const at = [20, 40, 60, 80].map((m) => beamAt(m * KM_PER_MILE));
    expect(at.map((b) => +(b.widthKm / KM_PER_MILE).toFixed(1))).toEqual([0.3, 0.7, 1, 1.3]);
    // Middle of the beam at 80 miles: about 6,900 feet over the radar.
    expect(at[3]!.middleKm * FT_PER_KM).toBeGreaterThan(6700);
    expect(at[3]!.middleKm * FT_PER_KM).toBeLessThan(7100);
    for (let i = 1; i < 4; i++) expect(at[i]!.bottomKm).toBeGreaterThan(at[i - 1]!.bottomKm);
  });
  it("says it in plain words", () => {
    expect(beamWords(20 * KM_PER_MILE)).toBe("20 miles from the radar the beam is 0.3 miles wide. It reaches down close to the ground.");
    expect(beamWords(80 * KM_PER_MILE)).toMatch(/^80 miles from the radar the beam is 1\.3 miles wide\. Nothing below about 3,\d00 feet is seen\.$/);
  });
});
