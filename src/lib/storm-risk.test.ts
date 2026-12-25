import { expect, it } from "vitest";
import type { OutlookResponse } from "./api/types";
import { outlookDay, riskAt } from "./storm-risk";

const at = (s: string) => Date.parse(`2026-05-${s}:00Z`);
const PLACE = { lat: 35.2, lon: -97.4 };
const outlook = (rank: number, name: string, expires: string) =>
  ({ day: 1, kind: "categorical", valid: null, expires: new Date(at(expires)).toISOString(), features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-99, 33], [-95, 33], [-95, 37], [-99, 37], [-99, 33]]] }, properties: { label: "", name, fill: "", stroke: "", rank } }] }) as unknown as OutlookResponse;

it("asks for the day that has the storms' hour: they run from 12 to 12 UTC", () => {
  expect(outlookDay(at("10T21:00"), at("10T14:00"))).toBe(1);
  // Tonight, until 7 AM in Oklahoma; tomorrow afternoon.
  expect(outlookDay(at("11T08:00"), at("11T02:00"))).toBe(1);
  expect(outlookDay(at("11T21:00"), at("11T02:00"))).toBe(2);
  // At 6 AM this afternoon's storms are in the next day's outlook.
  expect(outlookDay(at("10T21:00"), at("10T11:00"))).toBe(2);
  expect(outlookDay(at("12T21:00"), at("10T14:00"))).toBe(3);
  expect(outlookDay(at("13T21:00"), at("10T14:00"))).toBeNull();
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
