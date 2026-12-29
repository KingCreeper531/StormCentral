import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { hasEnded, inEffect, normalizeAlerts, type RawAlertFeature } from "../alerts";
import { translator } from "../i18n/core";
import { parseWwa } from "../feeds/hazards";
import { alertRow, endsLine } from "../opening";
import { announceLonger } from "../calm-words";
import { announceNew, type Said } from "../opening-tracks";
import { readPush } from "../push/message";
import { inForce, noteNews, packNews, readMessage, type NwsMessage } from "../server/push/news";
import { UNIT_PRESETS } from "../weather/units";
import { warningNotification } from "./engine";
import { widgetSnapshot, keepLastGood } from "./widget";
import { endOf, endsAt, newsFor, openEnded, remember, type Runs, type Told } from "./told";
import { noteRuns } from "./told-more";
import { sinceTold } from "./told-more";
import stories from "./warning-checks.json";

/** The device's time zone, wherever the tests run. */
vi.hoisted(() => void (process.env.TZ = "America/New_York"));

// The hurricane warning's own bulletins for Highlands County, Florida (WarningRulesTest.java has the same).
type Props = RawAlertFeature["properties"];
const ian = stories.real[1]!.messages as unknown as Record<string, Props>;
const river = stories.real[2]!.messages as unknown as Record<string, Props>;
const HOUR = 3_600_000;
const NOW = Date.parse("2022-09-27T21:28:00Z");
const RAN_OUT = Date.parse(ian.hurricane!.expires!);
const PLACE = { id: "home", name: "Sebring", lat: 27.5, lon: -81.44 };
const CFG = { settings: { enabled: true, level: "warnings" }, places: [PLACE], rules: [], units: UNIT_PRESETS.imperial, drone: {} } as unknown as Parameters<typeof warningNotification>[5];
const read = (p: Props, now = NOW) => normalizeAlerts([{ geometry: null, properties: p }], now)[0]!;
const say = (lang: "en" | "es", now = NOW) => ({ t: translator(lang), units: UNIT_PRESETS.imperial, now, timeZone: "America/New_York" }) as Parameters<typeof alertRow>[1];

/** The weather service sends no end; should it ever send the message's own time as one, the event line still says that there's none. */
const WAYS = [["no end is sent", {}], ["the message's time is sent as the end", { ends: ian.hurricane!.expires }], ["no event line", { parameters: {} }]] as [string, Partial<Props>][];

describe.each(WAYS)("a hurricane warning, when %s", (_, more) => {
  const a = read({ ...ian.hurricane!, ...more });

  it("goes on until further notice, past its bulletin's time", () => {
    expect(openEnded(a)).toBe(true);
    expect(hasEnded(a, RAN_OUT + HOUR)).toBe(false);
    expect(normalizeAlerts([{ geometry: null, properties: { ...ian.hurricane!, ...more } }], RAN_OUT + HOUR)).toHaveLength(1);
    expect(inEffect([a], RAN_OUT + 5 * HOUR)).toHaveLength(1);
  });

  it("says so everywhere, in both languages", () => {
    expect([alertRow(a, say("en")).until, alertRow(a, say("es")).until]).toEqual(["until further notice", "hasta nuevo aviso"]);
    expect(endsLine(a, say("en"))).toBe("In effect until further notice.");
    const note = (lang: "en" | "es") => warningNotification({ a, event: "x", level: 0 }, [a], PLACE, "27.5,-81.44", NOW, { ...CFG, lang }).body;
    expect(note("en")).toMatch(/^Do what officials tell you\. Until further notice\.(?: \S.*)?$/);
    expect(note("es")).toMatch(/^Haz lo que digan las autoridades\. Hasta nuevo aviso\.$/);
  });
});

it("a storm's warning keeps its message's time, and one with an end keeps that", () => {
  const tornado = read({ ...ian.hurricane!, event: "Tornado Warning", parameters: { VTEC: ["/O.NEW.KTBW.TO.W.0045.220927T2127Z-000000T0000Z/"] } });
  expect(endsAt(tornado)).toBe(RAN_OUT);
  const wind = read({ ...ian.hurricane!, event: "Wind Advisory", ends: "2022-09-28T10:00:00Z", parameters: {} });
  expect([openEnded(wind), endsAt(wind)]).toEqual([false, Date.parse("2022-09-28T10:00:00Z")]);
});

describe("the notification that is showing", () => {
  const since = (told: Told, now: number) => sinceTold(told, [], "home", now, runs).filter((x) => x.event === "2022.KTBW.HU.W.1009");
  const runs: Runs = {};
  const heard = () => {
    const told: Told = { ends: {}, levels: {} };
    for (const n of newsFor(told, [read(ian.hurricane!)], "home", NOW)) remember(told, n);
    noteRuns(runs, told, [read(ian.hurricane!)], "home", NOW);
    return told;
  };

  it("goes when the warning is taken back before its bulletin has run out", () => {
    expect(since(heard(), RAN_OUT - HOUR)).toMatchObject([{ a: null, gone: true }]);
  });

  it("stays while the next bulletin is only late, for six hours", () => {
    const told = heard();
    expect([1, 5].flatMap((h) => since(told, RAN_OUT + h * HOUR))).toEqual([]);
    expect(since(told, RAN_OUT + 7 * HOUR)).toMatchObject([{ a: null }]);
  });

  it("and counts from when it was last listed, for one that stays on the list", () => {
    expect(endOf(read(ian.hurricane!, NOW), RAN_OUT + 3 * HOUR)).toBe(RAN_OUT + 9 * HOUR);
  });
});

it("a screen reader hears it once, not with every bulletin", () => {
  const said: Said = { ends: {}, levels: {} };
  const [first, next] = [read(ian.hurricane!), read(ian["its update"]!)];
  expect(announceNew([first], said, PLACE, say("en"))).toMatch(/^Hurricane Warning until further notice\./);
  const later = say("en", Date.parse("2022-09-27T22:58:00Z"));
  expect([announceNew([next], said, PLACE, later), announceLonger([next], said, PLACE, later)]).toEqual([null, null]);
});

it("the widget says it, and keeps it for a day while nobody answers", () => {
  const shown = widgetSnapshot(PLACE, "F", null, [read(ian.hurricane!)], NOW);
  expect(shown.alert).toMatchObject({ event: "Hurricane Warning", zone: "America/New_York", open: "2022-09-28T21:28:00.000Z" });
  const silent = widgetSnapshot(PLACE, "F", null, null, RAN_OUT + HOUR);
  expect(keepLastGood(silent, shown, { forecast: true, alerts: false }, RAN_OUT + HOUR).alert).toEqual(shown.alert);
  expect(keepLastGood(silent, shown, { forecast: true, alerts: false }, NOW + 25 * HOUR).alert).toBeNull();
  expect(keepLastGood(silent, shown, { forecast: true, alerts: true }, RAN_OUT + HOUR).alert).toBeNull();
});

it.each([["hurricane warning", ian.hurricane!, NOW], ["river flood", river.new!, Date.parse("2022-09-29T14:46:00Z")]] as const)("a message from our server has no end either: %s", (_, p, now) => {
  const m = readMessage({ geometry: null, properties: { ...p, affectedZones: ["https://api.weather.gov/zones/forecast/FLZ265"] } } as unknown as NwsMessage, now);
  expect(inForce([m])).toHaveLength(1);
  const text = packNews(noteNews({}, m, now)!, now);
  // Older phones go by x, and can only say that.
  expect(JSON.parse(text)).toMatchObject({ x: Date.parse(p.expires!) / 1000, f: 8 });
  const got = readPush(text);
  if (got.kind !== "warn") throw new Error(got.kind);
  expect([openEnded(got.alert), hasEnded(got.alert, Date.parse(p.expires!) + HOUR)]).toEqual([true, false]);
});

it("the hazard map keeps it past its bulletin's time, and a statement not", () => {
  const row = (prod_type: string) => ({ geometry: { type: "Polygon" as const, coordinates: [[[-82, 27], [-81, 27], [-81, 28], [-82, 28], [-82, 27]]] as [number, number][][] }, properties: { cap_id: prod_type, prod_type, wfo: "KTBW", issuance: "2022-09-27T21:27:00Z", expiration: ian.hurricane!.expires!, ends: " " } });
  const list = parseWwa({ features: ["Hurricane Warning", "Storm Surge Watch", "Flood Warning", "Special Weather Statement"].map(row) }, RAN_OUT + HOUR);
  expect(list.map((a) => a.event).sort()).toEqual(["Flood Warning", "Hurricane Warning", "Storm Surge Watch"]);
});
