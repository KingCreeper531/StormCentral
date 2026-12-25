import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { following, nearWarnings, pickLead, timeLeftPct } from "./lead";

const HERE = { lat: 40, lon: -100 };
const NOW = Date.parse("2026-06-01T20:10:00Z");
function warning(id: string, event: string, at: [number, number], o: Partial<WeatherAlert> = {}): WeatherAlert {
  const [lon, lat] = at;
  return {
    id, event, headline: null, severity: "", urgency: "", certainty: "", sent: "2026-06-01T20:00:00Z", effective: "", expires: "2026-06-01T21:00:00Z", ends: null,
    areaDesc: "", sender: "", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 100, motion: null,
    geometry: { type: "Polygon", coordinates: [[[lon - 0.2, lat - 0.2], [lon + 0.2, lat - 0.2], [lon + 0.2, lat + 0.2], [lon - 0.2, lat + 0.2], [lon - 0.2, lat - 0.2]]] },
    ...o,
  };
}
const severe = warning("s", "Severe Thunderstorm Warning", [-100, 40]);
const tornado = warning("t", "Tornado Warning", [-101, 40]);
const flood = warning("f", "Flash Flood Warning", [-100.5, 40], { tags: ["FLASH FLOOD EMERGENCY"], rank: 130 });
const far = warning("far", "Tornado Warning", [-90, 40]);

describe("the warning that leads", () => {
  it("is the most serious one near the place", () => {
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe, far], place: HERE })?.id).toBe("s");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe, tornado, far], place: HERE })?.id).toBe("t");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe, tornado, flood], place: HERE })?.id).toBe("f");
    // One that has been seen comes before the flood, as in every list.
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe, { ...tornado, tags: ["OBSERVED"] }, flood], place: HERE })?.id).toBe("t");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [far], place: HERE })).toBeNull();
    expect(pickLead({ now: NOW, pick: "auto", warnings: [], place: HERE })).toBeNull();
  });
  it("counts the ones near the place, or in the scene", () => {
    expect(nearWarnings({ warnings: [severe, tornado, far], place: HERE })).toHaveLength(2);
    expect(nearWarnings({ warnings: [severe, tornado, far], place: HERE, view: { west: -92, east: -88, south: 38, north: 42 } })).toEqual([far]);
  });
  it("is one the scene shows, while a scene is on", () => {
    const view = { west: -92, east: -88, south: 38, north: 42 };
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe, tornado, far], place: HERE, view })?.id).toBe("far");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [severe], place: HERE, view })).toBeNull();
  });
  it("is the one picked, wherever it is and whatever kind, until it ends", () => {
    expect(pickLead({ now: NOW, pick: { id: "far" }, warnings: [severe, tornado, far], place: HERE })?.id).toBe("far");
    const watch = warning("w", "Tornado Watch", [-100, 40]);
    expect(pickLead({ now: NOW, pick: { id: "w" }, warnings: [severe], all: [watch], place: HERE })?.id).toBe("w");
    expect(pickLead({ now: NOW, pick: { id: "gone" }, warnings: [severe], place: HERE })?.id).toBe("s");
    expect(pickLead({ now: NOW, pick: "none", warnings: [severe, tornado], place: HERE })).toBeNull();
  });
  it("gives the lead back once the picked one ends, also when the map's list is old and still has it", () => {
    const over = warning("o", "Severe Thunderstorm Warning", [-103, 40], { ends: "2026-06-01T20:05:00Z" });
    expect(pickLead({ now: NOW, pick: { id: "o" }, warnings: [severe], all: [severe, over], place: HERE })?.id).toBe("s");
    expect(pickLead({ now: NOW - 6 * 60_000, pick: { id: "o" }, warnings: [severe], all: [severe, over], place: HERE })?.id).toBe("o");
  });
  it("follows a warning through its updates", () => {
    const next = warning("t2", "Tornado Warning", [-101, 40], { references: ["t"] });
    expect(following("t", [severe, next])?.id).toBe("t2");
    expect(pickLead({ now: NOW, pick: { id: "t" }, warnings: [severe, next], place: HERE })?.id).toBe("t2");
  });
  it("doesn't jump between two that are alike, but gives way to a worse one", () => {
    const other = warning("s2", "Severe Thunderstorm Warning", [-100.5, 40]);
    const outside = warning("s3", "Severe Thunderstorm Warning", [-101, 40]);
    expect(pickLead({ now: NOW, pick: "auto", warnings: [outside, other], place: HERE })?.id).toBe("s2");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [outside, other], place: HERE, before: "s3" })?.id).toBe("s3");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [outside, severe], place: HERE, before: "s3" })?.id).toBe("s");
    expect(pickLead({ now: NOW, pick: "auto", warnings: [outside, tornado], place: HERE, before: "s3" })?.id).toBe("t");
  });
});

describe("the time bar", () => {
  it("shows what is left of the warning's whole time", () => {
    const at = (m: string) => Date.parse(`2026-06-01T20:${m}:00Z`);
    expect(timeLeftPct(severe, at("00"))).toBe(100);
    expect(timeLeftPct(severe, at("45"))).toBe(25);
    // An update sent at 8:30 of a warning from 8:00 doesn't start over.
    expect(timeLeftPct({ ...severe, sent: "2026-06-01T20:30:00Z", issued: "2026-06-01T20:00:00Z" }, at("45"))).toBe(25);
    expect(timeLeftPct(severe, Date.parse("2026-06-01T22:00:00Z"))).toBe(0);
    expect(timeLeftPct({ ...severe, expires: "nonsense" }, at("00"))).toBeNull();
  });
});

it("the place's own warning without its outline leads there, and nowhere else", () => {
  const bare = { ...tornado, id: "bare", geometry: null };
  const given = { now: NOW, pick: "auto" as const, warnings: [bare], place: HERE };
  expect(pickLead({ ...given, own: new Set(["bare"]) })).toBe(bare);
  expect(pickLead(given)).toBeNull();
  expect(pickLead({ ...given, own: new Set(["bare"]), view: { west: -100, east: -90, south: 30, north: 40 } })).toBeNull();
  expect(nearWarnings({ ...given, own: new Set(["bare"]) })).toHaveLength(1);
});
