import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import type { WeatherAlert } from "@/lib/api/types";
import { setTapped } from "@/lib/tapped";
import { AlsoHere, othersHere } from "./also-here";

const page = vi.hoisted(() => ({ lang: "en" }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));

const NOW = Date.parse("2026-12-28T17:00:00Z");
const alert = (id: string, event: string, more: Partial<WeatherAlert> = {}) =>
  ({ id, event, tags: [], severity: "Moderate", sent: "2026-12-28T12:00:00Z", effective: "2026-12-28T12:00:00Z", onset: "2026-12-28T12:00:00Z", expires: "2026-12-29T00:00:00Z", ends: "2026-12-29T00:00:00Z", color: "#228b22", area: true, geometry: null, source: "nws", ...more }) as unknown as WeatherAlert;
const WIND = alert("wind", "High Wind Warning");
const FLOOD = alert("flood", "Coastal Flood Warning");
const SURF = alert("surf", "High Surf Advisory");
const FAR = alert("far", "Winter Storm Warning");
const tap = (ids: string[], alerts = [FAR, SURF, FLOOD, WIND]) => ({ ids, at: { lat: 40, lng: -70 }, was: [FAR, SURF, FLOOD, WIND], alerts, open: () => {} });
const others = (...of: Parameters<typeof othersHere>) => othersHere(...of).map((a) => a.id);

afterEach(() => {
  setTapped(undefined);
  page.lang = "en";
});

it("names the others where the map was tapped, the most serious first, and not itself", () => {
  const at = tap(["wind", "flood", "surf"]);
  expect(others(at, WIND, NOW)).toEqual(["flood", "surf"]);
  expect(others(at, FLOOD, NOW)).toEqual(["wind", "surf"]);
});

it("says nothing for one that is alone there, or was opened from a list", () => {
  expect(others(tap(["wind"]), WIND, NOW)).toEqual([]);
  expect(others(tap(["wind", "flood"]), FAR, NOW)).toEqual([]);
  expect(others(undefined, WIND, NOW)).toEqual([]);
});

it("leaves out what is over or was cancelled since, and follows an update", () => {
  const newer = alert("flood-2", "Coastal Flood Warning", { references: ["flood"] });
  const over = alert("surf", "High Surf Advisory", { ends: "2026-12-28T16:00:00Z", expires: "2026-12-28T16:00:00Z" });
  expect(others(tap(["wind", "flood", "surf"], [WIND, newer, over]), WIND, NOW)).toEqual(["flood-2"]);
  // Its own newer version isn't another one, seen from either.
  expect(others(tap(["wind", "flood"], [WIND, newer]), newer, NOW)).toEqual(["wind"]);
  expect(others(tap(["wind", "flood"], [WIND, newer]), FLOOD, NOW)).toEqual(["wind"]);
});

it("follows a zone alert sent anew, which has another id and doesn't name the one before", () => {
  const anew = alert("flood-2", "Coastal Flood Warning", { sent: "2026-12-28T16:30:00Z" });
  const elsewhere = alert("flood-3", "Coastal Flood Warning", { area: undefined, geometry: { type: "Polygon", coordinates: [[[-60, 39], [-59, 39], [-59, 41], [-60, 39]]] } });
  expect(others(tap(["wind", "flood"], [WIND, elsewhere, anew]), WIND, NOW)).toEqual(["flood-2"]);
  // Not another office's, and not one that was there all along.
  expect(others(tap(["wind", "flood"], [WIND, alert("flood-2", "Coastal Flood Warning", { sender: "NWS Boston" })]), WIND, NOW)).toEqual([]);
  // The opened one's own successor isn't another warning, whichever of the two is open.
  const wind2 = alert("wind-2", "High Wind Warning");
  expect(others(tap(["wind", "flood"], [wind2, FLOOD]), WIND, NOW)).toEqual(["flood"]);
  expect(others(tap(["wind", "flood"], [wind2, FLOOD]), wind2, NOW)).toEqual(["flood"]);
});

it("keeps two of one kind from one office apart when both are sent anew", () => {
  const river = alert("flood-b", "Coastal Flood Warning");
  const [one, two] = ["new-a", "new-b"].map((id) => alert(id, "Coastal Flood Warning"));
  expect(others({ ...tap(["wind", "flood", "flood", "flood-b"], [WIND, one!, two!]), was: [WIND, FLOOD, river] }, WIND, NOW)).toEqual(["new-a", "new-b"]);
});

it("knows the spot past the date line, where the map counts on", () => {
  const aleutians = alert("a", "Tornado Warning", { area: undefined, geometry: { type: "Polygon", coordinates: [[[178, 51], [179.9, 51], [179.9, 53], [178, 53], [178, 51]]] } });
  expect(others({ ...tap(["wind", "a"], [WIND, aleutians]), at: { lat: 52, lng: -181 } }, WIND, NOW)).toEqual(["a"]);
});

it("names no storm's warning that only lies beside the spot", () => {
  const box = (w: number) => ({ area: undefined, geometry: { type: "Polygon" as const, coordinates: [[[w, 39], [w + 1, 39], [w + 1, 41], [w, 41], [w, 39]]] } });
  const [here, beside] = [alert("a", "Tornado Warning", box(-70.5)), alert("b", "Severe Thunderstorm Warning", box(-69.9))];
  expect(others(tap(["a", "b", "wind"], [here, beside, WIND]), here, NOW)).toEqual(["wind"]);
});

it("is a list of buttons with the name and the time, in Spanish too", () => {
  const html = () => renderToStaticMarkup(createElement(AlsoHere, { alert: WIND, now: NOW, timeZone: "America/New_York" }));
  expect(html()).toBe("");
  setTapped(tap(["wind", "flood"]));
  expect(html()).toMatch(/Also where you tapped.*<button type="button".*Coastal Flood Warning.*Until 7:00/);
  page.lang = "es";
  expect(html()).toMatch(/También donde tocaste.*Aviso/);
});

it("says that another country has a warning at the same spot, for the one that was opened there", () => {
  const html = (a: WeatherAlert) => renderToStaticMarkup(createElement(AlsoHere, { alert: a, now: NOW, timeZone: "America/Denver" as never }));
  const mexico = { country: "MX", open: () => {} };
  setTapped({ ...tap(["wind"]), abroad: mexico });
  expect(html(WIND)).toContain("Mexico has a warning here too");
  expect(html(FAR)).toBe("");
  page.lang = "es";
  expect(html(WIND)).toContain("México también tiene un aviso aquí");
  setTapped(tap(["wind"]));
  expect(html(WIND)).toBe("");
});
