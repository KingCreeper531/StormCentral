import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator, type Lang } from "@/lib/i18n/core";
import { openingState, type Speaking } from "@/lib/opening";
import type { IncomingStorm } from "@/lib/storm-eta";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { PhoneLead } from "./brief-lead";

const page = vi.hoisted(() => ({ lang: "en", large: true, low: false }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: (q: string) => (q.includes("15rem") ? page.large : page.low && q.includes("520px")), useIsDesktop: () => false }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("./warnings-age", () => ({ WarningsAge: () => null }));
beforeEach(() => Object.assign(page, { lang: "en", large: true, low: false }));

const now = Date.parse("2026-12-24T03:00:00Z");
const place = { name: "Norman, OK", lat: 35.22, lon: -97.44 };
const at = (min: number) => new Date(now + min * 60_000).toISOString();
let n = 0;
const alert = (event: string, tags: string[] = [], rank = 90) =>
  ({ id: `${event}${++n}`, event, tags, rank, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), motion: null, geometry: null }) as unknown as WeatherAlert;
const tornado = alert("Tornado Warning", [], 120), flood = alert("Flash Flood Warning"), watch = alert("Flood Watch", [], 20);

const html = (...local: WeatherAlert[]) => draw(local);
const draw = (local: WeatherAlert[], storms: IncomingStorm[] = []) => {
  const say: Speaking = { t: translator(page.lang as Lang), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" };
  const model = { opening: openingState({ place, local, unknown: false, checkedAt: now, storms }, say), place, say, tracks: [], marks: [], retry: () => {}, retrying: false } as unknown as OpeningModel;
  return renderToStaticMarkup(createElement(PhoneLead, { model, mapped: true }));
};
const words = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("a warning over Radar's map, on a phone with very large text", () => {
  it("is what to do, its name and until when, and a button that opens the rest", () => {
    const h = html(tornado);
    expect(words(h)).toMatch(/^Take cover now Tornado Warning until 9:30 PM/);
    expect(h).toMatch(/<button type="button" aria-expanded="false"/);
    expect(h).not.toMatch(/What to do|truncate|line-clamp/);
    page.lang = "es";
    expect(words(html(tornado))).toMatch(/^Refúgiate ahora Aviso de tornado hasta las 9:30/);
  });
  it("counts the others, but a second tornado warning and an emergency keep their row", () => {
    expect(words(html(tornado, flood, watch))).toContain("and 2 more");
    const second = words(html(tornado, alert("Tornado Warning", [], 119), watch));
    expect(second.match(/Tornado Warning/g)!.length).toBeGreaterThan(1);
    expect(second).toContain("and 1 more");
    expect(words(html(tornado, alert("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"], 100)))).toMatch(/emergency/i);
  });
  it("says where to go with a flood, and what makes this one worse", () => {
    // Never hidden for want of room: "Take cover now" alone sends people to a basement.
    for (const lang of ["en", "es"]) {
      page.lang = lang;
      const line = /<p class="([^"]*)">(Lowest floor that stays dry|Piso más bajo que siga seco)/.exec(html(tornado, flood))!;
      expect(line[1]).not.toMatch(/hidden|sr-only|max-height/);
    }
    page.lang = "en";
    expect(words(html(alert("Tornado Warning", ["OBSERVED"], 130)))).toMatch(/seen|observed|on the ground|confirmed/i);
  });
  it("is a storm's title and whose estimate it is when that leads, with the first alert by its name", () => {
    const storm = { id: "a", etaMin: 13, arrivesAt: now + 13 * 60_000, level: 2, distanceKm: 11, headingDeg: 90, speedKt: 27, maxHailIn: 1.5, maxDbz: 65, tvs: null, meso: null, radar: "KTLX", stormId: "A1", lat: 35.22, lon: -97.56 } as IncomingStorm;
    const said = words(draw([watch], [storm]));
    expect(said).toMatch(/9:13 PM( C[SD]T)? Our estimate\. Follow official warnings\. Flood Watch$/);
    expect(said).not.toMatch(/more|arrives in/);
  });
  it("is one short line for what needn't be acted on at once, and a press opens the rest", () => {
    const advisory = alert("Wind Advisory", [], 10);
    const h = html(watch, advisory);
    expect(words(h)).toMatch(/^Flood Watch until 9:30 PM( C[SD]T)? and 1 more$/);
    expect(h.match(/<button/g)).toHaveLength(1);
    expect(h).toMatch(/aria-expanded="false"/);
    expect(words(html(advisory))).toMatch(/^Wind Advisory until 9:30 PM( C[SD]T)?$/);
    // Called an emergency, but nothing that leads: never behind "and 1 more".
    expect(words(html(watch, alert("Civil Emergency Message", [], 5)))).not.toMatch(/and 1 more/);
    page.large = false;
    expect(html(watch, advisory)).not.toMatch(/and 1 more/);
  });
  it("keeps the strong colour of major flooding: folded to one line it looked like an advisory", () => {
    const major = { ...alert("Flood Warning", [], 60), description: "Passaic River at Pine Brook affecting Morris County.\n\n* WHAT...Major flooding is occurring and major flooding is forecast.\n\n* WHERE...Passaic River at Pine Brook.\n\n* WHEN...Until further notice." } as WeatherAlert;
    const h = html(major, watch);
    expect(h).toMatch(/<section[^>]*class="[^"]*bg-urgent-2[^"]*"/);
    expect(words(h)).toMatch(/ Flood Watch$/);
    expect(html(watch)).toMatch(/<section[^>]*class="[^"]*on-frame/);
  });
  it("keeps every word where the warnings can't be checked", () => {
    const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" };
    const opening = openingState({ place, local: [watch], unknown: true, checkedAt: now - 3_600_000, storms: [] }, say);
    const drawn = (C: typeof PhoneLead) => renderToStaticMarkup(createElement(C, { model: { opening, place, say, tracks: [], marks: [], retry: () => {}, retrying: false } as unknown as OpeningModel, mapped: true }));
    const large = drawn(PhoneLead);
    page.large = false;
    expect(large).toBe(drawn(PhoneLead));
  });
  it("is the usual bar at an ordinary text size, and a watch is a row", () => {
    page.large = false;
    expect(html(tornado)).toContain("What to do");
    page.large = true;
    expect(words(html(watch))).toMatch(/Flood Watch/);
  });
});

describe("a tornado warning over Radar's map, on a phone held sideways", () => {
  beforeEach(() => Object.assign(page, { large: false, low: true }));
  /** The rows under the slab that are in sight. */
  const rows = (h: string) => (h.includes('class="[--focus-offset:-3px] hidden') ? "folded" : "rows");
  it("has a watch and an advisory by name in the slab, not in a row that takes the map", () => {
    const h = html(tornado, watch, alert("Wind Advisory", [], 10));
    expect(rows(h)).toBe("folded");
    expect(h).toMatch(/<button type="button" aria-expanded="false" aria-controls="[^"]+"[^>]*>Flood Watch and 1 more/);
    expect(h).toContain("What to do");
    expect(html(tornado, alert("Wind Advisory", [], 10))).toMatch(/aria-expanded="false"[^>]*>Wind Advisory</);
    page.lang = "es";
    expect(html(tornado, watch)).toMatch(/aria-expanded="false"[^>]*>Vigilancia|aria-expanded="false"[^>]*>[A-ZÁÉ]/);
  });
  it("never folds another warning, nor an emergency", () => {
    for (const other of [flood, alert("Severe Thunderstorm Warning"), alert("Tornado Warning", [], 119), alert("Civil Emergency Message", [], 5)]) expect(rows(html(tornado, other, watch))).toBe("rows");
  });
  it("folds only there: not upright, and not under another warning", () => {
    expect(rows(html(flood, watch))).toBe("rows");
    page.low = false;
    expect(rows(html(tornado, watch))).toBe("rows");
  });
});
