import { afterEach, describe, expect, it } from "vitest";
import "../i18n/all";
import type { WeatherAlert } from "../api/types";
import { SURE, zoneInUS } from "../us-clocks";
import { CLOCKS, clockInZone } from "../us-hours";
import { warningNotification } from "./engine";
import { widgetSnapshot } from "./widget";
import { clockOf, endBy } from "./format";
import checks from "./place-clock-checks.json";
import type { SavedPlace, WatchConfig } from "./types";

/** By whose clock a notification says when a warning ends (Android runs the same list: PlaceClockTest.java). */
const phone = process.env.TZ;
afterEach(() => void (phone == null ? delete process.env.TZ : (process.env.TZ = phone)));

describe("when a warning ends, by the clock people there live by", () => {
  it("has the same places as Android", () => expect(SURE).toEqual(checks.boxes));

  it.each(checks.cases)("$what", (c) => {
    process.env.TZ = c.phone;
    const [now, end] = [Date.parse(c.now), Date.parse(c.ends)];
    for (const lang of ["en", "es"] as const) expect(endBy(clockOf(c), end, now, lang)).toBe(c[lang]);
    const a = { id: "x", event: "Tornado Warning", sent: c.now, expires: c.ends, ends: c.ends, tags: [], headline: "As it came.", description: "", areaDesc: "" } as unknown as WeatherAlert;
    const place = { id: "home", name: "Home", lat: c.lat, lon: c.lon } as SavedPlace;
    const says = warningNotification({ a, event: "x", level: 0 }, [a], place, "home", now, { settings: {}, clock: "12" } as unknown as WatchConfig);
    expect(says.body).toBe(`Take cover now. Until ${c.en}. As it came.`);
    expect(widgetSnapshot(place, "F", null, [a], now).alert!.zone).toBe(zoneInUS(c));
  });

  it("shows what the browser's own clocks show, all year", () => {
    for (const zone of Object.keys(CLOCKS)) {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
      for (let at = Date.UTC(2026, 0, 1, 0, 30); at < Date.UTC(2029, 0, 1); at += 3_600_000) {
        const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
        const { off, letters } = clockInZone(zone, at);
        if ((Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!) - at) / 1000 !== off || p.timeZoneName !== letters) throw new Error(`${zone} ${new Date(at).toISOString()}: ${off} ${letters}, ${p.timeZoneName}`);
      }
    }
  });
});
