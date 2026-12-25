/**
 * Nobody has seen a real red warning of Canada's yet. So here is one of every kind it warns of, made up, from its list
 * through to the words on the page, in both languages: the opening, the low bar, "What to do", the lists and the widget.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import { alertMeaning } from "@/lib/alert-meaning";
import { widgetSnapshot } from "@/lib/alerting/engine";
import type { WeatherAlert } from "@/lib/api/types";
import { parseEccc } from "@/lib/feeds/hazards";
import { translator } from "@/lib/i18n/core";
import { eventName } from "@/lib/i18n/nws-events";
import { openingState, whatToDo, type Speaking } from "@/lib/opening";
import { announceNew } from "@/lib/opening-tracks";
import { byDanger } from "@/lib/warning-advice";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { OtherAlerts } from "./alert-rows";
import { WarningSlab } from "./warning-slab";

const now = Date.parse("2027-01-10T15:00:00Z");
const place = { name: "Gaspé, QC", lat: 48.83, lon: -64.49 };
const outline = { type: "Polygon", coordinates: [[[-65, 48.5], [-64, 48.5], [-64, 49.2], [-65, 49.2], [-65, 48.5]]] };
const KINDS = "tornado,severe thunderstorm,storm surge,coastal flooding,hurricane,tropical storm,blizzard,winter storm,snowfall,snow squall,freezing rain,flash freeze,rainfall,wind,Les Suêtes wind,extreme cold,heat,fog,dust storm,air quality,tsunami,something new".split(",");
const list = (...entries: [kind: string, color: string, type?: string][]): WeatherAlert[] =>
  parseEccc(
    { type: "FeatureCollection", features: entries.map(([kind, color, type = "warning"], i) => ({ type: "Feature", id: `9${i}_fea1-${i}`, geometry: outline, properties: { alert_code: `K${i}`, alert_type: type, alert_name_en: `${kind} ${type}`, alert_text_en: "Made up.", feature_name_en: "Gaspé", province: "QC", status_en: "issued", risk_colour_en: color, publication_datetime: "2027-01-10T14:00:00Z", expiration_datetime: "2027-01-11T14:00:00Z", event_end_datetime: "2027-01-11T14:00:00Z" } })) } as never,
    now,
  );

describe.each(["en", "es"] as const)("a red warning of Canada's, in %s", (lang) => {
  const t = translator(lang);
  const say = { t, units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Toronto" } as Speaking;
  const open = (national: WeatherAlert[]) => openingState({ place, local: [], national, checkedAt: now, covered: false, unknown: false, canada: "some", theirAt: now } as never, say);

  it.each(KINDS.filter((k) => k !== "tsunami"))("%s: leads in red with what to do, on every page", (kind) => {
    const o = open(list([kind, "red"]));
    expect([o.kind, o.warning?.level]).toEqual(["red", "red"]);
    const { action, instruction, until } = o.warning!;
    expect(action).not.toBe(t("Read the full text"));
    expect(until).toMatch(lang === "en" ? /^red/ : /rojo/);
    for (const size of ["full", "bar"] as const) {
      const html = renderToStaticMarkup(createElement(WarningSlab, { warning: o.warning!, place, size }));
      expect(html).toContain("on-warn");
      for (const words of [action, size === "full" ? instruction.text : action]) expect(html.replace(/&#x27;/g, "'"), size).toContain(words);
    }
    const w = whatToDo(o.warning!.alert, o.alerts, say);
    expect(w.title).toBe(action);
    expect(w.steps.length).toBeGreaterThan(0);
    // None of it is Canada's, so none may stand under its name.
    expect([w.ours, instruction.credit, ...w.steps.map((s) => s.credit)].filter((x) => x !== true && x !== null)).toEqual([]);
    expect(announceNew(o.alerts, { ends: {}, levels: {} }, place, say)).toContain(action);
    // Below its name in Radar's list never the milder words for yellow.
    if (kind !== "tornado") expect(alertMeaning(o.warning!.alert, now, t)).toBe(action);
  });

  it("comes before everything that isn't red, everywhere: only a tornado is before it", () => {
    const all = list(["storm surge", "yellow"], ["severe thunderstorm", "yellow"], ["hurricane", "orange"], ["snow squall", "red", "watch"], ["rainfall", "red"], ["tornado", "yellow"]);
    expect(open(all).alerts.slice(0, 2).map((a) => a.event)).toEqual(["Tornado Warning", "Rainfall Warning"]);
    expect([...all].sort(byDanger).slice(0, 2).map((a) => a.event)).toEqual(["Tornado Warning", "Rainfall Warning"]);
    for (const other of all.filter((a) => !/Tornado|Rainfall/.test(a.event))) expect(widgetSnapshot({ id: "x", ...place }, "C", null, [other, all.find((a) => a.event === "Rainfall Warning")!], now, null, lang).alert?.event).toBe(`${t("Red")}: ${eventName(lang, "Rainfall Warning")}`);
    // And an orange one before a yellow one of a kind that sounds worse.
    expect(widgetSnapshot({ id: "x", ...place }, "C", null, list(["storm surge", "yellow"], ["blizzard", "orange"]), now, null, lang).alert?.event).toBe(`${t("Orange")}: ${eventName(lang, "Blizzard Warning")}`);
  });

  it("of the sea comes before one for the wind of the same color: it may mean leaving", () => {
    for (const color of ["red", "orange"]) for (const sea of ["coastal flooding", "storm surge"]) expect(open(list(["wind", color], [sea, color])).warning!.action).toBe(t("Leave now if you are told to"));
  });

  it("for a tornado sends nobody to a basement beside an orange or red one for rain, and does beside a yellow one", () => {
    // What's left when the warnings against a basement are taken out.
    const advised = (s: string) => s.replace(/not in a basement that can flood|stay out of a basement|no en un sótano que pueda inundarse|no entres a (un|ningún) sótano/gi, "");
    const said = (color: string) => {
      const o = open(list(["tornado", "red"], ["rainfall", color]));
      expect(o.warning!.alert.event).toBe("Tornado Warning");
      const slabs = (["full", "bar"] as const).map((size) => renderToStaticMarkup(createElement(WarningSlab, { warning: o.warning!, place, size })));
      return advised([...slabs, o.warning!.both?.text ?? o.warning!.instruction.text, ...whatToDo(o.warning!.alert, o.alerts, say).steps.map((s) => s.text), announceNew(o.alerts, { ends: {}, levels: {} }, place, say)].join(" "));
    };
    for (const color of ["orange", "red"]) expect(said(color)).not.toMatch(/basement|sótano/i);
    expect(said("orange")).toContain(t("Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.").split(",")[0]);
    expect(said("yellow")).toMatch(/basement|sótano/i);
  });

  it("under another red one is a red row", () => {
    const o = open(list(["blizzard", "red"], ["wind", "red"]));
    expect(renderToStaticMarkup(createElement(OtherAlerts, { opening: o, say }))).toContain("bg-warn-2");
  });
});
