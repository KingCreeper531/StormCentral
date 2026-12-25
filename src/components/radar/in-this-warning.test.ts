import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { Figures, InThisWarning, type Counted } from "./in-this-warning";

vi.mock("@/lib/places/kinds", () => ({ SHOWN_KINDS: ["airport", "school", "care", "mobileHomes", "hospital", "emergencyHospital"] }));
vi.mock("@/lib/places/places", async (real) => ({ ...(await real<object>()), insideArea: vi.fn(async () => null), PEOPLE_YEAR: 2020 }));

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const show = (counted: Counted) => plain(renderToString(createElement(Figures, { counted })));
const places = { hospital: 2, emergencyHospital: 0, school: 1204, care: 12, mobileHomes: 0, airport: 1 };
const alert = (event: string) => ({ event, geometry: { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 35]]] } }) as WeatherAlert;

describe("what's in this warning", () => {
  it("rounds the people and never shows a 0", () => {
    const text = show({ people: 183_412, places, missing: [] });
    expect(text).toContain("About 180,000 people lived here in the 2020 Census");
    expect(text).toContain("Hospitals 2 mapped");
    expect(text).toContain("Schools 1,204 mapped");
    expect(text).toContain("Mobile home parks none mapped");
    expect(text).toContain("Not every emergency room is listed.");
    expect(text).toContain("Many mobile homes are not in a park.");
    expect(text).toContain("not a count of who is there now: some places may have closed or be missing");
    expect(text).not.toMatch(/\b0 mapped|helter/);
  });
  it("has a line for emergency hospitals only where there is one", () => {
    expect(show({ people: 9_000, places, missing: [] })).not.toMatch(/emergency hospital/i);
    expect(show({ people: 9_000, places: { ...places, hospital: 0, emergencyHospital: 1 }, missing: [] })).toContain("Hospitals none mapped Emergency hospitals 1 mapped");
  });
  it("doesn't say there are none where the lists hardly have any", () => {
    const text = show({ people: 230_000, places: { hospital: 0, emergencyHospital: 0, school: 47, care: 0, mobileHomes: 0, airport: 0 }, missing: ["assistedLiving", "mobileHomes", "privateSchools"] });
    expect(text).toContain("Nursing and assisted living homes not all on our lists");
    expect(text).toContain("Mobile home parks not on our lists");
    expect(text).toContain("Public schools 47 mapped");
    expect(text).toContain("Public airports none mapped");
    expect(show({ people: 230_000, places: { hospital: 0, emergencyHospital: 0, school: 47, care: 2, mobileHomes: 0, airport: 0 }, missing: ["assistedLiving"] })).toContain("living homes 2 mapped, not all");
  });
  it("says fewer than 100 rather than a small number", () => {
    for (const people of [0, 42, 99]) expect(show({ people, places, missing: [] })).toContain("Fewer than 100 people lived here in the 2020 Census");
    expect(show({ people: 104, places, missing: [] })).toContain("About 100 people");
  });
  it("says nothing before there's an answer, and nothing about other alerts", () => {
    for (const event of ["Tornado Warning", "Tornado Watch"]) expect(renderToString(createElement(InThisWarning, { alert: alert(event) }))).toBe("");
  });
  it("comes after the warning's own text and the way to its instructions", () => {
    const code = readFileSync(join(import.meta.dirname, "alert-detail.tsx"), "utf8");
    for (const own of ["{words}", "{flowing(a.instruction)}", "Full text and safety instructions", "<SpotterReports r="]) {
      expect(code).toContain(own);
      expect(code.indexOf(own)).toBeLessThan(code.indexOf("<InThisWarning"));
    }
  });
});
