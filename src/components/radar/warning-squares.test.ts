import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AlertReports } from "@/lib/alert-reports";
import type { WeatherAlert } from "@/lib/api/types";
import { firstPlace, type Where } from "@/lib/first-place";
import { translator } from "@/lib/i18n/core";
import { WarningSquares } from "./warning-squares";

const NOW = Date.parse("2026-12-23T22:40:00Z");
const alert = (id: string, more: Partial<WeatherAlert>): WeatherAlert => ({
  id, event: "Flash Flood Warning", headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: "2026-12-23T22:20:00Z", effective: "2026-12-23T22:20:00Z",
  expires: "2026-12-23T23:30:00Z", ends: "2026-12-23T23:30:00Z", areaDesc: "Okaloosa, FL; Santa Rosa, FL", sender: "NWS Mobile AL", description: "", instruction: null, hazards: {}, tags: [],
  color: "#8b0000", rank: 80, motion: null, geometry: { type: "Polygon", coordinates: [] }, category: "warning", ...more,
});
const none = { tornadoes: 0, maxHailIn: null, maxWindMph: null, reports: [] } as unknown as AlertReports;
const two = { ...none, reports: [{}, {}] } as unknown as AlertReports;
const where: Where = (a) => [firstPlace(a, { lat: 35, lon: -97 }, translator("en"))];
const words = (items: WeatherAlert[], reports: AlertReports) =>
  renderToString(createElement(WarningSquares, { items, reportsFor: () => reports, selectedId: null, onSelect: () => {}, now: NOW, timeZone: "America/Chicago", emptyTitle: "", where }))
    .replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the warning squares", () => {
  it("say where the warning is, with storm reports as without", () => {
    expect(words([alert("a", {})], none)).toBe("Flash Flood Warning Okaloosa, FL 50 min left");
    expect(words([alert("a", {})], two)).toBe("Flash Flood Warning Okaloosa, FL 50 min left 2 reports");
  });
  it("say when a storm's warning came without its outline", () => {
    expect(words([alert("a", { geometry: null })], none)).toBe("Flash Flood Warning Okaloosa, FL no outline 50 min left");
    expect(words([alert("b", { geometry: null, event: "Winter Storm Warning" })], none)).not.toContain("outline");
  });
  it("say nothing of the time of one without an end", () => {
    expect(words([alert("a", { ends: null, expires: "" })], none)).toBe("Flash Flood Warning Okaloosa, FL");
  });
  it("add the state to forecast zones, which come without", () => {
    expect(words([alert("b", { event: "Special Weather Statement", areaDesc: "Johnston; Bryan", states: ["OK"] })], none)).toContain("Johnston, OK");
  });
  it("say how far one is that isn't over the place, in words a screen reader has too", () => {
    const say = (away: string | false) => renderToString(createElement(WarningSquares, { items: [alert("a", {})], reportsFor: () => none, selectedId: null, onSelect: () => {}, now: NOW, timeZone: "America/Chicago", emptyTitle: "", where: () => ["Santa Rosa, FL and 1 more", away] as [string, string | false] })).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(say("12 mi away")).toMatch(/Santa Rosa, FL and 1 more 12 mi away 50 min left/);
    expect(say(false)).not.toContain("away");
  });
});
