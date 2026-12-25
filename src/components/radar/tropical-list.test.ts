import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseAdvisories } from "@/lib/feeds/typhoons-parse";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { issuedIn } from "@/lib/weather/view";
import { TropicalDetail } from "./tropical-detail";
import { TropicalList } from "./tropical-list";

const NOW = Date.parse("2026-10-15T10:00Z");
const guam = parseAdvisories(readFileSync(join(__dirname, "../../lib/feeds/__fixtures__/guam-two-storms.txt"), "utf8"), NOW)!.storms;
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ");
const html = (more: Partial<Parameters<typeof TropicalList>[0]>) => renderToStaticMarkup(createElement(TropicalList, { storms: [], west: true, warned: true, timeZone: "Pacific/Guam", now: NOW, selectedId: null, onSelect: () => {}, ...more }));
const list = (more: Partial<Parameters<typeof TropicalList>[0]>) => words(html(more));

describe("the list of tropical cyclones", () => {
  it("is empty only where the National Hurricane Center looks", () => {
    expect(list({ west: false })).toContain("No active tropical cyclones");
  });
  it("never says there's no typhoon in the western Pacific: with storms, without, and when it couldn't be loaded", () => {
    for (const more of [{}, { guamFailed: true }, { storms: guam }]) {
      const text = list(more);
      expect(text).not.toMatch(/no active|no typhoons|there are none/i);
      expect(text).toMatch(/There may be (other )?typhoons in the western Pacific/);
      expect(html(more)).toContain('href="https://www.weather.gov/gum/Cyclones"');
    }
    expect(list({ guamFailed: true })).toContain("couldn't be loaded");
    expect(list({ guamFailed: true })).not.toContain("right now");
  });
  it("says when one advisory of several couldn't be read, with the way to Guam's page", () => {
    expect(list({ storms: guam, unread: 1 })).toContain("One advisory from Guam couldn't be read, so a storm may be missing or out of date.");
    expect(html({ storms: guam, unread: 1 })).toContain('href="https://www.weather.gov/gum/Cyclones"');
    expect(list({ unread: 1 })).toContain("A typhoon advisory from Guam couldn't be read");
    expect(list({ unread: 1 })).not.toContain("right now");
    expect(list({ storms: guam })).not.toContain("couldn't be read");
  });
  it("says so too to somebody elsewhere who has the map there", () => {
    expect(list({ west: false, storms: guam, unread: 1 })).toContain("One advisory from Guam couldn't be read");
    expect(html({ west: false, unread: 1 })).toContain('href="https://www.weather.gov/gum/Cyclones"');
    expect(list({ west: false, storms: guam })).not.toContain("western Pacific");
  });
  it("sends people to the warnings only where the National Weather Service warns", () => {
    expect(list({})).toContain("Typhoon warnings for your place are under Warnings.");
    expect(list({ warned: false })).not.toContain("under Warnings");
  });
  it("names Guam as the source, with the time the storm was there", () => {
    const text = list({ storms: guam });
    expect(text).toContain("Tropical Depression Champi");
    expect(text).toContain("NWS Guam Position from 7:00 PM");
    expect(text).toContain("Guam's last advisory on it");
    expect(text).not.toContain("Hurricane");
  });
  it("says in Spanish when it was there, today and yesterday", () => {
    const es = translator("es");
    const [storm] = guam;
    expect(es("Position from {time}", { time: issuedIn("Pacific/Guam", storm!.updated!, NOW, es) }).replace(/[\u202f\u00a0]/g, " ")).toMatch(/^Posición a las 7:00 p\.\s?m\./);
    expect(es("Position from {time}", { time: issuedIn("Pacific/Guam", storm!.updated!, NOW + 10 * 3_600_000, es) })).toMatch(/^Posición el \S+ a las 7:00/);
  });
  it("has no cone and no forecast in Guam's details", () => {
    for (const storm of guam) {
      const text = words(renderToStaticMarkup(createElement(TropicalDetail, { storm, now: NOW, timeZone: "Pacific/Guam" })));
      expect(text).not.toMatch(/cone|Hurricane|NHC|Pressure/);
      expect(text).toContain("We have no forecast track for it.");
      expect(text.includes("last advisory on this storm")).toBe(storm.guam!.last);
    }
  });
});
