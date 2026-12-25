import { describe, expect, it, vi } from "vitest";
import "./i18n/all";
import { alertCategory } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { translator } from "./i18n/core";
import { isOfficialWarning, noneOut } from "./none-out";
import { isAnswered, officialNow, openingState, type OpeningInput, type Speaking } from "./opening";
import { incomingStorms } from "./storm-eta";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { UNIT_PRESETS } from "./weather/units";

vi.stubEnv("TZ", "America/Chicago");
const NORMAN = { name: "Norman, OK", lat: 35.2226, lon: -97.4395 };
/** 7:46 PM in Norman. */
const NOW = Date.parse("2023-04-20T00:46:00Z");
const MIN = 60_000;
const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
const es: Speaking = { ...say, t: translator("es") };
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");
const iso = (min: number) => new Date(NOW + min * MIN).toISOString();

const box = (west: number, east: number) => ({ type: "Polygon" as const, coordinates: [[[west, 35], [east, 35], [east, 35.4], [west, 35.4], [west, 35]]] });
const HERE = box(NORMAN.lon - 0.3, NORMAN.lon + 0.3);
/** Its edge this many km east of Norman. */
const beside = (km: number) => box(NORMAN.lon + km / 90.8, NORMAN.lon + 0.6);

let n = 0;
const RANK: Record<string, number> = { "Tornado Warning": 120, "Flash Flood Warning": 90, "Severe Thunderstorm Warning": 95 };
const alert = (event: string, ends: number, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: `${event}-${++n}`, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: iso(-40), effective: iso(-40), expires: iso(ends), ends: iso(ends), areaDesc: "", sender: "NWS Norman OK",
  description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: RANK[event] ?? 30, motion: null, geometry: HERE, category: alertCategory(event), ...o,
});
/** Twenty minutes off, so a storm leads. */
const storms = incomingStorms(
  [{ id: "TLX-A0", radar: "TLX", stormId: "A0", ...destination(NORMAN, 270, 17), time: iso(0), motion: { fromDeg: 270, speedKt: 26 }, tvs: null, meso: null, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 62 } as unknown as StormCell],
  NORMAN, NOW, { inside: () => false, clear: () => true },
);
const open = (o: Partial<OpeningInput>) => openingState({ place: NORMAN, local: [], unknown: false, checkedAt: NOW - 20_000, country: { at: NOW - 20_000, whole: true }, storms, ...o }, say);
const line = (o: Partial<OpeningInput>, s = say) => {
  const w = officialNow(open(o), NORMAN, s)!;
  return plain(`${w.now} ${w.more}`.trim());
};

const CAN = "An official warning can come any minute.";
const UNKNOWN = `${CAN} Follow official warnings.`;
const NONE = `${CAN} None is out for Norman right now.`;

describe("what may be said of official warnings beside a storm", () => {
  it("goes through every state of both lists, and says none only where both know it", () => {
    // How each list is, and how old: the oracle below is written from the rule, not from the code.
    const states = { fresh: 0.4, minutes: 6, old: 14, failed: 6, missing: Infinity } as const;
    const owns = {
      empty: () => [],
      watch: () => [alert("Tornado Watch", 200)],
      warning: () => [alert("Flood Warning", 200)],
      marine: () => [alert("Gale Warning", 200)],
      // Ended a minute ago: in the older answers it was still on.
      ended: () => [alert("Tornado Warning", -1)],
      // Over long before any of the answers.
      over: () => [alert("Tornado Warning", -30)],
      cancelled: () => [alert("Tornado Warning", 20, { headline: "The Tornado Warning has been cancelled." })],
    };
    const countries = {
      empty: () => [],
      far: () => [alert("Tornado Warning", 20, { geometry: beside(5) })],
      beside: () => [alert("Severe Thunderstorm Warning", 20, { geometry: beside(1) }), alert("Tornado Warning", 20, { geometry: beside(1.5) })],
      watchBeside: () => [alert("Tornado Watch", 20, { geometry: beside(1) })],
      besideEnded: () => [alert("Tornado Warning", -1, { geometry: beside(1) })],
    };
    const seen: Record<string, number> = {};
    for (const [a, ownAge] of Object.entries(states))
      for (const [b, countryAge] of Object.entries(states))
        for (const [has, own] of Object.entries(owns))
          for (const [around, country] of Object.entries(countries)) {
            const [mine, theirs] = [a === "missing" ? [] : own(), b === "missing" ? [] : country()];
            const input: Partial<OpeningInput> = {
              local: mine, national: theirs,
              checkedAt: a === "missing" ? 0 : NOW - ownAge * MIN,
              // Failed: refused or stood in for, so it isn't its own whole word.
              answered: a !== "failed" && a !== "missing",
              country: { at: b === "missing" ? 0 : NOW - countryAge * MIN, whole: b !== "missing" && b !== "failed" },
            };
            const o = open(input);
            // Behind an official flood warning no estimate of ours leads.
            if (has === "warning" && a !== "missing") {
              expect(o.official).toBeNull();
              expect(o.noWarnings).toBeNull();
              continue;
            }
            const usable = (s: string) => s === "fresh" || s === "minutes";
            const known = usable(a) && usable(b);
            const clean = (["empty", "watch", "over", "cancelled"].includes(has) || (has === "ended" && a === "fresh")) && !(around === "besideEnded" && countryAge > 1);
            const age = Math.floor(Math.max(ownAge, countryAge));
            const want =
              around === "beside" && b !== "missing" ? "Tornado Warning right beside Norman. Follow official warnings."
              // (The country's, asked since it ended, holds none: then "couldn't check" isn't so.)
              : has === "ended" && a === "minutes" && b !== "fresh" ? "The Tornado Warning for Norman ran until 7:45 PM. We couldn't check for a new one since 7:40 PM. Follow official warnings."
              // One nearby may cover the other end of a large town: then "none" is only said of the point we check.
              : known && clean && around === "far" ? (age < 2 ? `${CAN} No warnings at the point we check for Norman.` : UNKNOWN)
              : known && clean ? (age < 2 ? NONE : `${CAN} None was out for Norman at the last check, ${age} min ago.`).replace("None", has === "watch" ? "No warning" : "None")
              : UNKNOWN;
            const w = officialNow(o, NORMAN, say)!;
            const said = plain(`${w.now} ${w.more}`.trim());
            expect(said, `${a} ${has} / ${b} ${around}`).toBe(want);
            // Nothing else on the page may say it where this doesn't.
            if (!/(None|No warning) (is|was) out/.test(said) && !o.noWarnings?.title.startsWith("No warnings at the point we check")) expect(o.noWarnings, `${a} ${has} / ${b} ${around}`).toBeNull();
            expect(o.calm).toBe(false);
            seen[want] = (seen[want] ?? 0) + 1;
          }
    expect(Object.keys(seen)).toHaveLength(8);
  });

  it("never says none after a warning that ended, on a page without a storm either", () => {
    const quiet = (o: Partial<OpeningInput>) => open({ storms: [], country: undefined, ...o });
    const was = alert("Tornado Warning", -1);
    const o = quiet({ local: [was], checkedAt: NOW - 6 * MIN });
    expect(o).toMatchObject({ kind: "checking", calm: false, noWarnings: null, notice: { about: "ended" } });
    expect(isAnswered(o)).toBe(false);
    expect([o.notice!.title, o.notice!.detail].map(plain)).toEqual(["The Tornado Warning for Norman ran until 7:45 PM", "We couldn't check for a new one since 7:40 PM."]);
    // The next answer is due any moment: not a word of failing yet.
    expect(quiet({ local: [was], checkedAt: NOW - 1.5 * MIN })).toMatchObject({ kind: "checking", noWarnings: null, notice: { title: "Checking warnings" } });
    // Asked since: over is over.
    expect(quiet({ local: [was] })).toMatchObject({ kind: "quiet", calm: true, noWarnings: { title: "No warnings for Norman" } });
  });

  it("names a warning beside the place on a quiet page too, and isn't calm", () => {
    const o = open({ storms: [], country: undefined, national: [alert("Tornado Warning", 20, { geometry: beside(0.5) })] });
    expect(o).toMatchObject({ kind: "quiet", calm: false, noWarnings: null, notice: { about: "beside", title: "Tornado Warning right beside Norman", detail: "Follow official warnings." } });
    expect(open({ storms: [], country: undefined })).toMatchObject({ calm: true, noWarnings: { title: "No warnings for Norman" } });
  });

  it("names the most dangerous beside the place, and a tornado's with a flash flood's", () => {
    const [flood, seen] = [alert("Flash Flood Warning", 20, { geometry: beside(1) }), alert("Tornado Warning", 20, { geometry: beside(1), rank: 5, tags: ["OBSERVED"] })];
    const storm = alert("Severe Thunderstorm Warning", 20, { geometry: beside(0.5) });
    expect(line({ national: [storm, seen] })).toBe("Tornado Warning right beside Norman. Follow official warnings.");
    expect(line({ national: [flood, storm, seen] })).toBe("Tornado Warning and Flash Flood Warning right beside Norman. Follow official warnings.");
  });

  it("follows a warning into its update", () => {
    const old = alert("Tornado Warning", -1);
    // Extended by a message only the country's list has yet: it holds here, so nothing ran out.
    const next = alert("Tornado Warning", 20, { references: [old.id] });
    const o = open({ local: [old], checkedAt: NOW - 6 * MIN, national: [next] });
    expect(o.kind).toBe("red");
    expect(noneOut({ own: { alerts: [old], at: NOW - 6 * MIN, whole: true }, country: { alerts: [next], at: NOW, whole: true }, here: [next] }, NORMAN, NOW, () => true)).toEqual({ is: "unknown", own: false });
    // One that has left the place, and ends beside it.
    expect(line({ local: [old], checkedAt: NOW - 6 * MIN, national: [{ ...next, geometry: beside(1) }] })).toBe("Tornado Warning right beside Norman. Follow official warnings.");
  });

  it("doesn't know in Canada, outside the covered area, with part of the list, or after sleep", () => {
    for (const o of [{ covered: false }, { covered: false, canada: "none" as const, theirAt: NOW }, { partial: true }, { old: true }, { answered: false }, { country: undefined }]) expect(line(o), JSON.stringify(o)).toBe(UNKNOWN);
  });

  it("counts warnings at sea and of the authorities, and no watch, advisory or statement", () => {
    for (const event of ["Gale Warning", "Storm Warning", "Hurricane Force Wind Warning", "Hazardous Seas Warning", "Heavy Freezing Spray Warning", "Special Marine Warning", "Red Flag Warning", "Civil Emergency Message", "Evacuation Immediate", "Tornado Warning"])
      expect(isOfficialWarning({ event }), event).toBe(true);
    for (const event of ["Gale Watch", "Tornado Watch", "Small Craft Advisory", "Freezing Spray Advisory", "Special Weather Statement", "Marine Weather Statement"]) expect(isOfficialWarning({ event }), event).toBe(false);
  });

  it("has each sentence in Spanish", () => {
    expect(line({}, es)).toBe("Puede llegar un aviso oficial en cualquier momento. Ahora no hay ninguno para Norman.");
    expect(line({ local: [alert("Tornado Warning", -1)], checkedAt: NOW - 6 * MIN, country: undefined }, es).replace(/p\.\s?m\./g, "p. m.")).toBe(
      "Aviso de tornado para Norman: estuvo vigente hasta las 7:45 p. m. No hemos podido comprobar si hay uno nuevo desde las 7:40 p. m. Sigue los avisos oficiales.",
    );
  });
});
