import { describe, expect, it } from "vitest";
import { ADDONS } from "./es/addons";
import { ALERTS } from "./es/alerts";
import { AUTO_OUTLOOK } from "./es/auto-outlook";
import { AVIATION } from "./es/aviation";
import { BROADCAST } from "./es/broadcast";
import { COMMON } from "./es/common";
import { COMMUNITY } from "./es/community";
import { DAILY } from "./es/daily";
import { DRIVE } from "./es/drive";
import { EVENTS } from "./es/events";
import { GAUGE } from "./es/gauge";
import { GUIDE } from "./es/guide";
import { HISTORY } from "./es/history";
import { LAYERS } from "./es/layers";
import { LIB } from "./es/lib";
import { MAP } from "./es/map";
import { MAP_DETAIL } from "./es/map-detail";
import { SURGE } from "./es/surge";
import { WATER_MARKS } from "./es/water-marks";
import { MARINE } from "./es/marine";
import { MODES } from "./es/modes";
import { NEXT_HOUR } from "./es/next-hour";
import { NEWS } from "./es/news";
import { NOTIFY } from "./es/notify";
import { OPENING } from "./es/opening";
import { OUTLOOK_RECORD } from "./es/outlook-record";
import { PAST_TORNADOES } from "./es/past-tornadoes";
import { PRACTICE } from "./es/practice";
import { PRIVACY } from "./es/privacy";
import { PRO } from "./es/pro";
import { RADAR } from "./es/radar";
import { SENTENCES } from "./es/sentences";
import { SETTINGS } from "./es/settings";
import { SHELL } from "./es/shell";
import { WHAT_CAME } from "./es/what-came";
import { WORLD } from "./es/world";

const AREAS = { ADDONS, ALERTS, AUTO_OUTLOOK, AVIATION, BROADCAST, COMMON, COMMUNITY, DAILY, DRIVE, EVENTS, GAUGE, GUIDE, HISTORY, LAYERS, LIB, MAP, MAP_DETAIL, MARINE, MODES, NEWS, NEXT_HOUR, NOTIFY, OPENING, OUTLOOK_RECORD, PAST_TORNADOES, PRACTICE, PRIVACY, PRO, RADAR, SENTENCES, SETTINGS, SHELL, SURGE, WATER_MARKS, WHAT_CAME, WORLD };
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("Spanish dictionaries", () => {
  it("never give one English key two different translations", () => {
    const seen = new Map<string, { area: string; es: string }>();
    const conflicts: string[] = [];
    for (const [area, dict] of Object.entries(AREAS)) {
      for (const [en, es] of Object.entries(dict)) {
        const prev = seen.get(en);
        if (prev && prev.es !== es) conflicts.push(`"${en}": ${prev.area} "${prev.es}" vs ${area} "${es}"`);
        else seen.set(en, { area, es });
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("keep every {placeholder} and leave nothing empty", () => {
    const bad: string[] = [];
    for (const [area, dict] of Object.entries(AREAS)) {
      for (const [en, es] of Object.entries(dict)) {
        if (!es.trim()) bad.push(`${area}: "${en}" is empty`);
        else if (placeholders(en).join() !== placeholders(es).join()) bad.push(`${area}: "${en}" → "${es}"`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("name the app's Settings page as its heading does", () => {
    const sent: string[] = [];
    const wrong: string[] = [];
    for (const dict of Object.values(AREAS)) {
      for (const [en, es] of Object.entries(dict)) {
        // "Settings, General", "Settings → Account". Glyph Interface is a page of a Nothing phone's own settings.
        const [, sep] = /Settings(, | → )(?=[A-Z])(?!Glyph)/.exec(en) ?? [];
        if (!sep) continue;
        sent.push(en);
        if (!es.includes(`${COMMON.Settings}${sep}`)) wrong.push(es);
      }
    }
    expect(sent.length).toBeGreaterThan(5);
    expect(wrong).toEqual([]);
  });
});
