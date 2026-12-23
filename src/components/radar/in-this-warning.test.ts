import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { Figures, InThisWarning, type Counted } from "./in-this-warning";

vi.mock("@/lib/places/places", async (real) => ({ ...(await real<object>()), insideArea: vi.fn(async () => null), PEOPLE_YEAR: 2020 }));

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const show = (counted: Counted) => plain(renderToString(createElement(Figures, { counted })));
const places = { school: 1204, care: 12, mobileHomes: 0, airport: 1 };
const alert = (event: string) => ({ event, geometry: { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 35]]] } }) as WeatherAlert;

describe("what's in this warning", () => {
  it("rounds the people and never shows a 0", () => {
    const text = show({ people: 183_412, places });
    expect(text).toContain("About 180,000 people live here (2020 Census)");
    expect(text).toContain("Schools 1,204 mapped");
    expect(text).toContain("Mobile home parks none mapped");
    expect(text).toContain("Many mobile homes are not in a park.");
    expect(text).toContain("some may have closed or be missing");
    expect(text).not.toMatch(/\b0 mapped|ospital|helter/);
  });
  it("says fewer than 100 rather than a small number", () => {
    for (const people of [0, 42, 99]) expect(show({ people, places })).toContain("Fewer than 100 people live here (2020 Census)");
    expect(show({ people: 104, places })).toContain("About 100 people");
  });
  it("keeps the room, with nothing to read in it, while the answer is on its way", () => {
    const html = renderToString(createElement(InThisWarning, { alert: alert("Tornado Warning") }));
    expect(html).toMatch(/^<section aria-hidden="true"/);
    expect(html).toContain("skeleton");
  });
  it("keeps no room for other alerts", () => {
    expect(renderToString(createElement(InThisWarning, { alert: alert("Tornado Watch") }))).toBe("");
  });
});
