import { describe, expect, it } from "vitest";
import nights from "./alerting/nights-as-read.json";
import { warningNotification } from "./alerting/engine";
import type { SavedPlace, WatchConfig } from "./alerting/types";
import { normalizeAlerts, type RawAlertFeature } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { DO_SO, tellsIn } from "./hurricane-says";
import "./i18n/all";
import { translator } from "./i18n/core";
import { describeWarning, openingState, whatToDo, type Speaking } from "./opening";
import { announceNew } from "./opening-tracks";
import { ownWords } from "./own-advice";
import { TOLD_TO } from "./push/message";
import { UNIT_PRESETS } from "./weather/units";

/** Hurricane Ian as the page had it at Fort Myers Beach: the newest bulletin of every warning, at that time. */
const { place, bulletins } = nights.FortMyersBeach;
type Bulletin = { sent: string; event: string; vtec: string; over?: boolean; expires?: string; ends?: string | null; events?: Bulletin[] };
const at = (iso: string): WeatherAlert[] => {
  const now = Date.parse(iso);
  const newest = new Map<string, Bulletin>();
  for (const b of (bulletins as unknown as Bulletin[]).flatMap((b) => b.events?.map((e) => ({ ...b, ...e })) ?? [b])) if (Date.parse(b.sent) <= now) newest.set(b.vtec.split(".").slice(2, 6).join("."), b);
  const on = [...newest.values()].filter((b) => !b.over && Date.parse(b.ends ?? b.expires!) > now);
  const raw = on.map((b) => ({ geometry: null, properties: { ...b, id: b.vtec, effective: b.sent, messageType: "Alert", severity: "Severe", areaDesc: "Lee", parameters: { VTEC: [b.vtec] } } }));
  return normalizeAlerts(raw as unknown as RawAlertFeature[], now);
};
const say = (iso: string, lang: "en" | "es" = "en"): Speaking => ({ t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: Date.parse(iso), timeZone: "America/New_York" });
const [LEAVE, , UP] = [DO_SO[1], DO_SO[2], DO_SO[3]];

describe("the page in a hurricane: Ian at Fort Myers Beach, September 26 to 29, 2022", () => {
  const LOOKS: [string, string][] = [
    ["2022-09-26T17:10:00-04:00", LEAVE],
    ["2022-09-27T12:00:00-04:00", LEAVE],
    // The wind's part says to shelter by now, the water's still to leave.
    ["2022-09-27T23:20:00-04:00", LEAVE],
    ["2022-09-28T05:28:00-04:00", UP],
    ["2022-09-28T09:20:00-04:00", UP],
    // Under the first Extreme Wind Warning, and between the two.
    ["2022-09-28T10:47:00-04:00", UP],
    ["2022-09-28T13:30:00-04:00", UP],
    ["2022-09-28T18:10:00-04:00", UP],
    ["2022-09-29T05:12:00-04:00", DO_SO[4]],
  ];
  it.each(LOOKS)("%s: %s", (iso, does) => {
    const alerts = at(iso).filter((a) => ["Storm Surge Warning", "Hurricane Warning"].includes(a.event));
    expect(alerts.length).toBeGreaterThan(0);
    const all = at(iso);
    for (const lang of ["en", "es"] as const) {
      const s = say(iso, lang);
      const here = { ...place, id: "home" } as unknown as SavedPlace;
      const words = s.t(does);
      for (const a of alerts) {
        const slab = describeWarning(a, place, s, { applies: true, alerts: all });
        const sheet = whatToDo(a, all, s);
        const spoken = announceNew([a], { ends: {}, levels: {} }, place, s)!;
        expect(slab.action, a.event).toBe(words);
        expect(sheet.title).toBe(words);
        expect(spoken).toContain(`${words}.`);
        expect(warningNotification({ a, event: "e", level: 0 }, all, here, "home", s.now, { lang, settings: {} } as unknown as WatchConfig).body).toMatch(new RegExp(`^${words}\\.`));
        if (lang === "es") expect(ownWords(a, false, s.t)).toContain(`${words}.`);
        // Not a word more about leaving, in any of it.
        if (does !== LEAVE) expect([slab.action, slab.instructionLine, sheet.title, spoken, ...sheet.steps.flatMap((x) => [x.title, x.text])].join(" ")).not.toMatch(/\bleave\b|evacua|evacúa/i);
        // Nor of the lowest floor where the water comes up.
        if (does === UP) expect(sheet.steps.map((x) => x.text).join(" ")).not.toMatch(/lowest level|nivel más bajo/);
        expect(sheet.steps.length).toBeGreaterThan(0);
      }
      // What leads the page has its words from the same list.
      const { warning } = openingState({ place, local: all, unknown: false, checkedAt: s.now }, s);
      if (alerts.some((a) => a.id === warning?.alert.id)) expect(warning!.action).toBe(words);
    }
  });

  it("without the bulletin's text says neither to leave nor to stay", () => {
    const iso = "2022-09-27T12:00:00-04:00";
    for (const a of at(iso).filter((a) => /Surge|Hurricane/.test(a.event)).map((a) => ({ ...a, description: "" }))) {
      const slab = describeWarning(a, place, say(iso), { applies: true, alerts: [a] });
      const sheet = whatToDo(a, [], say(iso));
      expect(slab.action).toBe(DO_SO[0]);
      expect([slab.instructionLine, ...sheet.steps.flatMap((x) => [x.title, x.text])].join(" ")).not.toMatch(/\bleave\b|evacuat/i);
    }
  });
});

it("reads the sentence behind a push message's number as that number", () => {
  expect(TOLD_TO.map((description) => tellsIn({ event: "Hurricane Warning", description }))).toEqual([0, 1, 2, 3, 4]);
  expect(tellsIn({ event: "Tropical Storm Warning", description: TOLD_TO[3]! })).toBe(0);
});
