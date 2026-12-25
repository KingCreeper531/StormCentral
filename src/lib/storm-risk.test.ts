import { expect, it } from "vitest";
import type { OutlookResponse } from "./api/types";
import { outlookDay, riskAt } from "./storm-risk";

const at = (s: string) => Date.parse(`2026-05-${s}:00Z`);
const PLACE = { lat: 35.2, lon: -97.4 };
const outlook = (rank: number, name: string, expires: string) =>
  ({ day: 1, kind: "categorical", valid: null, expires: new Date(at(expires)).toISOString(), features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-99, 33], [-95, 33], [-95, 37], [-99, 37], [-99, 33]]] }, properties: { label: "", name, fill: "", stroke: "", rank } }] }) as unknown as OutlookResponse;

it("asks for the day that has the storms' hour, by when the first day's outlook ends", () => {
  const ends = at("11T12:00");
  expect([outlookDay(at("10T21:00"), ends), outlookDay(at("11T08:00"), ends)]).toEqual([1, 1]);
  expect([outlookDay(at("11T21:00"), ends), outlookDay(at("12T21:00"), ends), outlookDay(at("13T21:00"), ends)]).toEqual([2, 3, null]);
  // At 11:30 UTC day 1 is already the next one: this afternoon's storms are in it, and nothing says how the last half hour is.
  const next = at("12T12:00");
  expect([outlookDay(at("11T21:00"), next), outlookDay(at("11T11:30"), next)]).toEqual([1, null]);
  expect(riskAt(outlook(3, "Slight risk", "12T12:00"), PLACE, at("11T21:00"), true)?.level).toBe(2);
  expect(outlookDay(at("11T21:00"), NaN)).toBeNull();
});

it("today from Slight on, later from Enhanced, and only for hours the outlook has", () => {
  const slight = outlook(3, "Slight risk", "11T12:00");
  expect(riskAt(slight, PLACE, at("10T21:00"), true)).toEqual({ level: 2, name: "Slight risk" });
  expect(riskAt(slight, PLACE, at("10T21:00"), false)).toBeNull();
  expect(riskAt(outlook(4, "Enhanced risk", "11T12:00"), PLACE, at("10T21:00"), false)).toEqual({ level: 3, name: "Enhanced risk" });
  expect(riskAt(outlook(2, "Marginal risk", "11T12:00"), PLACE, at("10T21:00"), true)).toBeNull();
  // Over by then, or for the day after.
  expect(riskAt(slight, PLACE, at("11T13:00"), true)).toBeNull();
  expect(riskAt(slight, PLACE, at("10T11:00"), true)).toBeNull();
  expect(riskAt(slight, { lat: 45, lon: -97 }, at("10T21:00"), true)).toBeNull();
  expect(riskAt(undefined, PLACE, at("10T21:00"), true)).toBeNull();
});
