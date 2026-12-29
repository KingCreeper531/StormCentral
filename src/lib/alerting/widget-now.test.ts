import { expect, it } from "vitest";
import { forPhoneClock, keepAirport, keepLastGood, type WidgetSnapshot } from "./engine";
import file from "./widget-now.json";

type Now = WidgetSnapshot["now"];
const now = Date.parse("2026-12-29T00:50:00Z");

it.each(file.cases)("what it is now on the widget: $name", ({ was, next, out }) => {
  expect(keepAirport(was as Now, next as Now, now)).toEqual(out);
});

it("the background check keeps the airport's word while it's good, the page replaces it at once", () => {
  const { was, next, out } = file.cases[0]!;
  const place = { name: "Burlington", lat: 44.48, lon: -73.21 };
  const snapshot = (n: object | null) => ({ place, unit: "F", now: n, alert: null, updated: new Date(now).toISOString() }) as WidgetSnapshot;
  const kept = (got: object, at = place) => keepLastGood({ ...snapshot(next), place: at }, snapshot(was), { forecast: true, alerts: true, ...got }, now).now;
  expect(kept({})).toEqual(out);
  expect(kept({ page: true })).toEqual(next);
  expect(kept({}, { ...place, lat: 40 })).toEqual(next);
  expect(kept({ forecast: false })).toEqual(was);
});

it("goes by the phone's clock, also a wrong one", () => {
  const s = { now: { tempC: 1, code: 71, text: "", hiC: null, loC: null, isDay: true, time: "", until: "2026-12-29T01:11:00Z" }, alert: null } as unknown as WidgetSnapshot;
  expect(forPhoneClock(s, now, now + 3_600_000).now?.until).toBe("2026-12-29T02:11:00.000Z");
  expect(forPhoneClock({ ...s, now: { ...s.now!, until: undefined } }, now, now).now?.until).toBeUndefined();
  expect(forPhoneClock({ ...s, now: null }, now, now).now).toBeNull();
});
