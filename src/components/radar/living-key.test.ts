import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { MAP } from "@/lib/i18n/es/map";
import { RADAR } from "@/lib/i18n/es/radar";
import { issuedIn, untilIn } from "@/lib/weather/view";
import { NOT_THERE, useLivingStore } from "@/store/living-store";
import { GRAYS, LivingNow, PAUSED } from "../map/living-now";
import { LivingKey } from "./living-key";

const key = () => renderToString(createElement(LivingKey));
const settings = (on = true) => renderToString(createElement(LivingNow, { on, covered: false }));
const initial = useLivingStore.getInitialState();
const nothing = { ...NOT_THERE };
const have = (state: Partial<typeof initial>) => void Object.assign(initial, nothing, state);

describe("a living map this device can't draw fast enough", () => {
  afterEach(() => have({}));
  it("says so in the key and under its switch, and nothing of what isn't drawn", () => {
    have({ slow: true });
    const words = PAUSED.replace("'", "&#x27;");
    expect(key()).toContain(words);
    expect(settings()).toContain(words);
    expect(settings()).not.toContain("Snow on the ground");
    expect(settings(false)).not.toContain(words);
  });
  it("is said in Spanish too", () => expect(MAP[PAUSED]).toContain("en pausa"));
  it("says nothing of it otherwise", () => {
    have({});
    expect(key()).toBe("");
    expect(settings()).not.toContain("paused");
  });
});

describe("the key while something hides the ground", () => {
  afterEach(() => have({}));
  const view = { look: "dark", night: 1, rivers: [], close: false, home: true, lights: false, grays: false, field: false } as const;
  const drawn = { snow: null, wet: 1, green: 1, rivers: 1 };
  it("says why there's no snow on the velocity picture, and not that it can't be had", () => {
    have({ drawn, view: { ...view, grays: true } });
    for (const said of [key(), settings()]) {
      expect(said).toContain(GRAYS.replaceAll("'", "&#x27;"));
      expect(said).not.toContain("available right now");
    }
  });
  it("says that a field over the whole map leaves the ground plain", () => {
    have({ drawn, view: { ...view, field: true } });
    expect(key()).toContain("the ground is plain");
    have({ drawn, view });
    expect(key()).not.toContain("the ground is plain");
  });
});

describe("the times and what is still to come", () => {
  afterEach(() => have({}));
  const view = { look: "dark", night: 1, rivers: [], close: false, home: true, lights: false, grays: false, field: false } as const;
  it("says nothing of a picture that is on its way, and says so when it can't be had", () => {
    have({ drawn: { snow: undefined, wet: undefined, green: undefined, rivers: 1 }, view });
    for (const said of [key(), settings()]) expect(said).not.toContain("available right now");
    have({ drawn: { snow: null, wet: null, green: null, rivers: 1 }, view });
    for (const said of [key(), settings()]) {
      expect(said).toContain("Snow isn&#x27;t available right now.");
      expect(said).toContain("Wet ground isn&#x27;t available right now.");
    }
  });
  it("reads right in Spanish, today and on another day", () => {
    const es = { lang: "es", locale: "es-US" } as const;
    const now = Date.parse("2026-12-28T18:00:00Z");
    const [today, before] = [Date.parse("2026-12-28T12:00:00Z"), Date.parse("2026-12-28T02:00:00Z")];
    const fill = (from: Record<string, unknown>, key: string, time: string) => String(from[key]).replace("{time}", time);
    const zone = "America/Chicago";
    const rivers = "High rivers: measured at {time} or later";
    expect(fill(MAP, rivers, issuedIn(zone, today, now, es))).toMatch(/medidos a las 6:00/);
    expect(fill(MAP, rivers, issuedIn(zone, before, now, es))).toMatch(/medidos el dom\.? a las 8:00/);
    expect(fill(MAP, "Rain of the 6 hours until {time}", untilIn(zone, today, now, es))).toMatch(/horas hasta las 6:00/);
    const snow = fill(RADAR, "Snow on the ground, NOAA's analysis of {time}. What fell or melted since isn't on it.", issuedIn(zone, today, now, es));
    expect(snow).toMatch(/hecho a las 6:00/);
    expect(snow).not.toMatch(/\.\s?\./);
  });
});
