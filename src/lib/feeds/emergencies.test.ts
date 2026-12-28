import { beforeEach, expect, it, vi } from "vitest";
import { parseEmergencies, withEmergencies } from "./emergencies";
import type { PointWarning } from "./storm-history-parse";
import { setUpstreamTransport } from "./upstream";

/** As the archive had them on December 25, 2026: Mayfield, Kentucky, and Kerrville, Texas. */
const EVENTS = [
  { year: 2021, phenomena: "TO", significance: "W", eventid: 38, issue: "2021-12-11T03:26:00Z", wfo: "PAH", states: "KY" },
  { year: 2025, phenomena: "FF", significance: "W", eventid: 39, issue: "2025-07-04T10:34:00Z", wfo: "EWX", states: "TX" },
];
const was = (kind: "TO" | "SV" | "FF", wfo: string, year: number, number: number) =>
  ({ name: { TO: "Tornado Warning", SV: "Severe Thunderstorm Warning", FF: "Flash Flood Warning" }[kind], phenomena: kind, key: { wfo, kind, number, year } }) as unknown as PointWarning;
const names = async (...w: PointWarning[]) => (await withEmergencies(w)).map((x) => x.name);
const asked = vi.fn();
beforeEach(() => asked.mockReset());

it("a past emergency has its name, also one that a warning became later", async () => {
  // Nothing to look up: nothing is asked for.
  setUpstreamTransport(asked);
  expect(await names(was("SV", "PAH", 2021, 38))).toEqual(["Severe Thunderstorm Warning"]);
  expect(asked).not.toHaveBeenCalled();
  // Without an answer the names stay.
  setUpstreamTransport(async () => Promise.reject(new Error("down")));
  expect(await names(was("TO", "PAH", 2021, 38))).toEqual(["Tornado Warning"]);
  setUpstreamTransport(async () => ({ events: EVENTS }));
  expect(await names(was("TO", "PAH", 2021, 36), was("TO", "PAH", 2021, 38), was("FF", "EWX", 2025, 39), was("FF", "EWX", 2024, 39), was("SV", "PAH", 2021, 38))).toEqual(["Tornado Warning", "Tornado Emergency", "Flash Flood Emergency", "Flash Flood Warning", "Severe Thunderstorm Warning"]);
});

it("something else in the list's place is no list", () => {
  for (const wrong of [null, {}, { events: [] }, "x"]) expect(() => parseEmergencies(wrong)).toThrow();
});
