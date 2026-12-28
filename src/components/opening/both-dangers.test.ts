import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { airAdvice } from "@/lib/broadcast/advice";
import { openingState, whatToDo, type Speaking } from "@/lib/opening";
import { announceNew } from "@/lib/opening-tracks";
import { creditLine } from "@/lib/warning-advice";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { WarningSlab } from "./warning-slab";

const now = Date.parse("2026-12-24T03:00:00Z");
const place = { name: "Norman, OK", lat: 35.22, lon: -97.44 };
const at = (min: number) => new Date(now + min * 60_000).toISOString();
let n = 0;
const alert = (event: string, tags: string[] = [], rank = 90) =>
  ({ id: `${event}${++n}`, event, tags, rank, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), motion: null, geometry: null }) as unknown as WeatherAlert;

const flood = alert("Flash Flood Warning"), emergency = alert("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"], 160);
const others = [alert("Tornado Warning", [], 120), alert("Tornado Warning", ["OBSERVED"], 130), alert("Tornado Warning", ["PDS"], 145), alert("Tornado Warning", ["TORNADO EMERGENCY"], 190), alert("Severe Thunderstorm Warning", [], 85), alert("Severe Thunderstorm Warning", ["DESTRUCTIVE"], 120), alert("Extreme Wind Warning", [], 115)];

/** What's left when the warnings against a basement are taken out. */
const advised = (s: string) => s.replace(/not in a basement that can flood|stay out of a basement|no en un sótano que pueda inundarse|no entres a (un|ningún) sótano/gi, "");
const BASEMENT = /basement|sótano/i;

describe("with a flash flood warning or emergency on, no advice of ours sends anyone to a basement", () => {
  for (const lang of ["en", "es"] as const) {
    const say: Speaking = { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" };
    for (const wet of [flood, emergency]) for (const other of others) {
      const local = [wet, other];
      it(`${lang}: ${other.event} ${other.tags.join()} with ${wet.tags[0] ?? wet.event}`, () => {
        const o = openingState({ place, local, unknown: false, checkedAt: now }, say);
        // Daily's large opening, and the low bar of the other pages. None of these warnings has words of its own, so all of it is ours.
        for (const size of ["full", "bar"] as const) {
          const html = renderToStaticMarkup(createElement(WarningSlab, { warning: openingState({ place, local, unknown: false, checkedAt: now }, { ...say }).warning!, place, size }));
          expect(advised(html)).not.toMatch(BASEMENT);
          if (!/Tornado/.test(other.event)) continue;
          // One line in the bar, one sentence on Daily, and the other warning's name only in its own row.
          expect(html).toContain(size === "bar" ? o.warning!.both!.short : o.warning!.both!.text);
          expect(html).not.toMatch(/Also in effect|También vigente/);
          if (size === "bar") expect(html).not.toMatch(/National Weather Service|inside it/);
        }
        for (const a of local) {
          const w = whatToDo(a, o.alerts, say);
          expect(advised([...w.steps.map((s) => creditLine(s, say.t)), ...w.also.map((x) => x.instructionLine)].join(" "))).not.toMatch(BASEMENT);
          expect(Object.values(airAdvice(a, say.t, true)).join(" ")).not.toMatch(BASEMENT);
        }
        expect(advised(announceNew(o.alerts, { ends: {}, levels: {} }, place, say)!)).not.toMatch(BASEMENT);
      });
    }
  }

  // Fort Myers Beach, September 28, 2022: extreme wind, hurricane and storm surge warnings at once, with 12 to 18 feet of water to come.
  it.each(["en", "es"] as const)("%s: with a storm surge warning on, nobody is sent to the lowest level or a basement either", (lang) => {
    const say: Speaking = { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" };
    const surge = alert("Storm Surge Warning", [], 95);
    for (const event of ["Extreme Wind Warning", "Hurricane Warning", "Tornado Warning", "Severe Thunderstorm Warning"]) {
      const a = alert(event, [], 120);
      const o = openingState({ place, local: [surge, a], unknown: false, checkedAt: now }, say);
      const steps = (others: WeatherAlert[]) => whatToDo(a, others, say).steps.map((s) => s.text).join(" ");
      const html = (["full", "bar"] as const).map((size) => renderToStaticMarkup(createElement(WarningSlab, { warning: o.warning!, place, size }))).join(" ");
      for (const text of [steps(o.alerts), html, announceNew(o.alerts, { ends: {}, levels: {} }, place, say)!]) {
        expect(advised(text), event).not.toMatch(BASEMENT);
        expect(text, event).not.toMatch(/lowest level|nivel más bajo/);
      }
      if (/Thunderstorm/.test(event)) continue;
      expect(steps(o.alerts)).toMatch(lang === "en" ? /lowest floor that stays dry.*higher floor.*closed attic/ : /piso más bajo que siga seco.*piso más alto.*ático cerrado/);
      // Alone it's the weather service's advice as it is.
      expect(steps([])).not.toMatch(/stays dry|siga seco/);
    }
    // Its own advice stays, by its bulletin: here without its text.
    expect(whatToDo(surge, [alert("Tornado Warning", [], 120)], say).title).toBe(say.t("Do what officials tell you"));
  });

  it("still says basement when there's no flood", () => {
    const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" };
    expect(whatToDo(others[0]!, [], say).steps[0]!.text).toMatch(BASEMENT);
    expect(whatToDo(others[4]!, [], say).steps[0]!.text).toMatch(BASEMENT);
    expect(airAdvice(others[0]!, say.t).rest).toMatch(BASEMENT);
  });
});
