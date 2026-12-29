import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { alertCategory, alertMatchesLevel } from "../alerting/engine";
import { dangerLevel } from "../alerting/told";
import { HttpError } from "../api/http-error";
import type { WeatherAlert } from "../api/types";
import { canadaNotification, frenchTime } from "../alerting/canada-words";
import { canadaAdvice } from "../canada-advice";
import { canadaLangOf, canadaZone } from "../canada-details";
import "../i18n/all";
import { alertsAt, canadaAlertsFeed, inZone } from "./canada-alerts";
import { readCanadaList, type CanadaList, type EcccFeature } from "./canada-list";
import { parseEccc } from "./hazards";
import { slabLevel, urgency } from "../warning-advice";

// Entries of December 24, 2026 as Canada sent them, at 04:52 and at 07:27 UTC.
// A phone in most of Ontario and Quebec.
vi.hoisted(() => void (process.env.TZ = "America/Toronto"));

const F = JSON.parse(readFileSync(join(__dirname, "__fixtures__/canada-alerts.json"), "utf8")) as { times: [string, string]; alerts: Record<string, { at: [number, number]; before: EcccFeature | null; after: EcccFeature }> };
const list = (when: 0 | 1): CanadaList => ({ features: Object.values(F.alerts).flatMap((x) => (when ? x.after : x.before) ?? []), asOf: F.times[when], partial: false, unread: 0 });
const at = (key: string, when: 0 | 1 = 1, lang: "en" | "fr" = "en") => {
  const [lat, lon] = F.alerts[key]!.at;
  return alertsAt(list(when), { lat, lon }, lang, Date.parse(F.times[when]));
};

describe("Canada's warnings at a place", () => {
  it("are those whose region holds it, by Canada's own number, in its own words", () => {
    const [a, ...more] = at("rain");
    expect(more).toEqual([]);
    expect(a).toMatchObject({ id: "eccc:322174711588030636202612230504_fea1-1014", event: "Rainfall Warning", areaDesc: "Baie-Saint-Paul area", said: { lang: "en", name: "Rainfall warning", color: "Yellow" } });
    expect(at("rain", 1, "fr")[0]).toMatchObject({ id: a!.id, event: "Rainfall Warning", said: { lang: "fr", name: "Avertissement de pluie", color: "Jaune" } });
    expect(at("rain", 1, "fr")[0]!.said!.text).toBe(F.alerts.rain!.after.properties.alert_text_fr);
    expect(at("accent")[0]!.event).toBe("Les Suêtes Wind Warning");
    expect(alertsAt(list(1), { lat: 43.65, lon: -79.38 }, "en", Date.parse(F.times[1]))).toEqual([]);
  });
  it("on the coast of British Columbia: a tsunami before red rain, as urgent as a red one", () => {
    const { at: [lat, lon], after } = F.alerts.rain!;
    const as = (name: string): EcccFeature => ({ ...after, properties: { ...after.properties, alert_name_en: name, risk_colour_en: "Red" } as EcccFeature["properties"] });
    const on = alertsAt({ ...list(1), features: ["rainfall warning", "tsunami warning"].map(as) }, { lat, lon }, "en", Date.parse(F.times[1])).sort((a, b) => urgency(b) - urgency(a));
    expect(on.map((a) => [a.event, slabLevel(a), Math.round(urgency(a) * 10) / 10])).toEqual([["Tsunami Warning", "orange", 2088], ["Rainfall Warning", "red", 2083.2]]);
  });
  it("keep their number when they're published anew", () => {
    const [then, now] = [at("republished", 0)[0]!, at("republished", 1)[0]!];
    expect(now.sent).not.toBe(then.sent);
    expect(now.id).toBe(then.id);
  });
  it("are gone once marked as ended, and there when they replace another", () => {
    expect(at("ends", 0)).toHaveLength(1);
    expect(at("ends", 1)).toEqual([]);
    expect(F.alerts.replaces!.after.properties.status_en).toBe("changed_from");
    expect(at("replaces")).toHaveLength(1);
  });
  it("count as warnings only when Canada calls them that: an orange watch is a watch", () => {
    expect(at("orange watch")[0]!.said!.color).toBe("Orange");
    expect(alertMatchesLevel(at("orange watch")[0]!, "warnings")).toBe(false);
    expect(alertMatchesLevel(at("orange watch")[0]!, "all")).toBe(true);
    for (const key of ["rain", "accent", "replaces", "republished"]) expect(alertMatchesLevel(at(key)[0]!, "warnings"), key).toBe(true);
  });
  it("are sorted into the kinds people can switch off", () => {
    const kind = (event: string) => alertCategory(event, "eccc");
    expect(["Rainfall Warning", "Storm Surge Warning", "Coastal Flooding Statement"].map(kind)).toEqual(["flood", "flood", "flood"]);
    expect(["Freezing Rain Warning", "Snow Squall Warning", "Flash Freeze Warning", "Arctic Outflow Warning", "Extreme Cold Warning"].map(kind)).toEqual(Array(5).fill("winter"));
    expect(["Tornado Warning", "Severe Thunderstorm Warning", "Hurricane Warning", "Heat Warning", "Les Suêtes Wind Warning", "Fog Advisory"].map(kind)).toEqual(["tornado", "severe", "tropical", "heat", "wind", "other"]);
    // The US's stay as they were.
    expect(alertCategory("Storm Surge Warning")).toBe("tropical");
  });
  it("aren't asked for where Canada doesn't warn", async () => {
    for (const q of ["lat=32.52&lon=-117.03", "lat=35.22&lon=-97.44", "lat=43.65", "lat=43.65&lon=-79.38&lang=de"]) await expect(canadaAlertsFeed.load(new URLSearchParams(q)), q).rejects.toMatchObject({ status: 400 });
    // The NWS has these, whatever it said a moment ago.
    for (const q of ["lat=42.36&lon=-71.06", "lat=47.61&lon=-122.33", "lat=42.36&lon=-83.07"]) await expect(canadaAlertsFeed.load(new URLSearchParams(q)), q).rejects.toMatchObject({ status: 409 });
  });
});

describe("Canada's list", () => {
  const now = Date.parse(F.times[1]);
  const features = list(1).features;
  const read = (more: object, last = { count: 0, at: 0 }) => readCanadaList({ features, numberMatched: features.length, timeStamp: F.times[1], ...more }, last, now);
  it("is whole when it says so", () => expect(read({})).toMatchObject({ partial: false, asOf: "2026-12-24T07:27:18.923Z" }));
  it("is doubted when it's cut short, empty, or suddenly half as long", () => {
    expect(read({ numberMatched: 519 }).partial).toBe(true);
    expect(read({ features: [], numberMatched: 0 }).partial).toBe(true);
    expect(read({}, { count: features.length * 3, at: now - 120_000 }).partial).toBe(true);
    // Hours later that's just how it is.
    expect(read({}, { count: features.length * 3, at: now - 3 * 3_600_000 }).partial).toBe(false);
  });
  it("is a fault when it's no list at all", () => expect(() => readCanadaList({}, { count: 0, at: 0 }, now)).toThrow());
});

describe("an entry of Canada's with a field missing, empty or of another kind", () => {
  const now = Date.parse(F.times[1]);
  const { at: [lat, lon], after } = F.alerts.replaces!;
  const FIELDS = ["alert_code", "alert_type", "alert_name_en", "alert_name_fr", "alert_text_en", "alert_text_fr", "feature_name_en", "feature_name_fr", "province", "publication_datetime", "expiration_datetime", "validity_datetime", "event_end_datetime", "risk_colour_en", "risk_colour_fr", "status_en"];
  const others = Object.values(F.alerts).filter((x) => x.after !== after).map((x) => x.after);
  const read = (f: unknown) => readCanadaList({ features: [f, ...others], timeStamp: F.times[1] }, { count: 0, at: 0 }, now);
  const said = (l: CanadaList, lang: "en" | "fr" = "en") => alertsAt(l, { lat, lon }, lang, now);
  const whole = said(read(after))[0]!;

  it.each(FIELDS.flatMap((k) => ([["missing", undefined], ["null", null], ["empty", ""], ["a number", 7], ["an object", {}], ["a time without a zone", "2026-12-24T18:00:00"]] as const).map(([how, v]) => [k, how, v] as const)))("%s %s: it's told about with what's left, and on the map", (k, _, v) => {
    // Its other end is gone as well: then it goes on.
    const f = { ...after, properties: { ...after.properties, [k]: v } };
    const list = read(f);
    expect(list.unread).toBe(0);
    const [a, ...more] = said(list);
    expect(more).toEqual([]);
    expect(a!.id).toBe(whole.id);
    if (!/name|type/.test(k)) expect(a!.event).toBe(whole.event);
    for (const lang of ["en", "fr"] as const) {
      const n = canadaNotification(said(list, lang)[0]!, "White River", now, "en", false);
      expect(n.title + n.body).not.toMatch(/undefined|\bnull\b|NaN|Invalid|\bUntil \.|Fin\u00a0: ?\./);
    }
    expect(parseEccc({ features: list.features }, now).length).toBe(parseEccc({ features: read(after).features }, now).length);
  });
  it("goes on when no end can be read, and says none", () => {
    const f = { ...after, properties: { ...after.properties, event_end_datetime: null, expiration_datetime: "soon", validity_datetime: null } };
    const [a] = said(read(f));
    expect([a!.ends, a!.expires]).toEqual([null, ""]);
    expect(canadaNotification(a!, "White River", now, "en", false).body).toMatch(/^Orange\. White River/);
  });
  it("is told once, whatever it lacks, not at each new list", () => {
    const f = { ...after, id: undefined, properties: { ...after.properties, publication_datetime: undefined } };
    const later = readCanadaList({ features: [f], timeStamp: "2026-12-24T07:30:00Z" }, { count: 0, at: 0 }, now);
    expect(said(read(f))[0]!.id).toBe(said(later)[0]!.id);
  });
  it("keeps its number on the map too, at each new list, or it would be read aloud again every minute", () => {
    const f = { ...after, properties: { ...after.properties, publication_datetime: undefined } };
    const ids = ["2026-12-24T07:30:00Z", "2026-12-24T07:31:00Z"].map((timeStamp) => parseEccc({ features: readCanadaList({ features: [f], timeStamp }, { count: 0, at: 0 }, now).features }, now)[0]!.id);
    expect(ids[0]).toBe(ids[1]);
  });
  it("leads the page without its type as with it: the name says what it is", () => {
    const level = (alert_type: string | undefined) => slabLevel(parseEccc({ features: read({ ...after, properties: { ...after.properties, alert_name_en: "tornado warning", risk_colour_en: "red", alert_type } }).features.slice(0, 1) }, now)[0]!);
    expect([level("warning"), level(undefined)]).toEqual(["red", "red"]);
  });
  it("goes on when its end is there and can't be read, whenever the entry runs out", () => {
    const [a] = said(read({ ...after, properties: { ...after.properties, event_end_datetime: "soon" } }));
    expect([a!.ends, a!.expires]).toEqual([null, ""]);
  });
  it("never gets an American name, though it's a kind nobody knows", () => {
    const f = { ...after, properties: { ...after.properties, alert_name_en: "tornado warning (test region)" } };
    expect(said(read(f))[0]!.event).toBe("Tornado Warning (test Region)");
  });
  it.each([null, 7, {}, { properties: {} }, { ...after, geometry: null }, { ...after, geometry: { type: "Polygon", coordinates: [[]] } }])("one that says nowhere it is for keeps the list from saying that there are none, and takes no other with it (%#)", async (f) => {
    const list = read(f);
    expect(list.unread).toBe(1);
    expect(list.features).toHaveLength(others.length);
    vi.resetModules();
    vi.useFakeTimers({ now, toFake: ["Date"] });
    (await import("./upstream")).setUpstreamTransport(async () => ({ features: [f, ...others], timeStamp: F.times[1] }));
    expect(await (await import("./canada-alerts")).canadaAlertsFeed.load(new URLSearchParams("lat=43.65&lon=-79.38"))).toMatchObject({ alerts: [], partial: true });
    expect(await (await import("./hazards")).hazardsFeed.load(new URLSearchParams("sources=eccc"))).toMatchObject({ unsure: true });
    vi.useRealTimers();
  });
  it("one that is over counts for nothing", () => {
    expect(read({ ...after, geometry: null, properties: { ...after.properties, status_en: "ended" } }).unread).toBe(0);
  });
});

describe("the times", () => {
  it("are by the place's clocks", () => {
    expect(inZone("2026-12-24T23:00:00Z", "America/Toronto")).toBe("2026-12-24T18:00:00-05:00");
    expect(inZone("2026-12-24T23:00:00Z", "America/St_Johns")).toBe("2026-12-24T19:30:00-03:30");
    const zones: [number, number, string, string][] = [
      [43.65, -79.38, "ON", "Toronto"], [49.77, -94.49, "ON", "Winnipeg"], [47.56, -52.71, "NL", "St_Johns"], [53.3, -60.33, "NL", "Goose_Bay"], [49.28, -123.12, "BC", "Vancouver"], [49.51, -115.77, "BC", "Edmonton"], [50.45, -104.62, "SK", "Regina"], [63.75, -68.52, "NU", "Iqaluit"], [47.38, -61.87, "QC", "Halifax"], [45.5, -73.57, "QC", "Toronto"],
    ];
    for (const [lat, lon, province, zone] of zones) expect(canadaZone({ lat, lon }, province), `${lat}, ${lon}`).toBe(`America/${zone}`);
  });
  it("in French name the day when it's another", () => {
    const now = Date.parse("2026-12-24T07:30Z");
    expect(frenchTime("2026-12-24T18:00:00-05:00", now)).toBe("18\u00a0h");
    expect(frenchTime("2026-12-24T18:05:00-05:00", now)).toBe("18\u00a0h\u00a05");
    expect(frenchTime("2026-12-25T18:00:00-05:00", now)).toBe("vendredi à 18\u00a0h");
    expect(frenchTime("2027-01-01T06:00:00-05:00", now)).toBe("1er janvier à 6\u00a0h");
  });
});

describe("the notification", () => {
  const now = Date.parse(F.times[1]);
  it("has Canada's name, when, and its whole text, not a word left out", () => {
    const a = at("replaces")[0]!;
    const en = canadaNotification(a, "White River", now, "en", false);
    expect(en.title).toBe("Snow squall warning: White River");
    expect(a.said!.text.split(/\n\s*\n/).length).toBeGreaterThan(2);
    expect(en.body).toBe(`Orange. From 11 AM until Fri 11 PM. White River - Dubreuilville. Environment Canada: ${a.said!.text}`);
  });
  it("says midnight as the US warnings do", () => {
    const a = { ...at("replaces")[0]!, onset: undefined, ends: "2026-12-26T00:00:00-05:00" };
    expect(canadaNotification(a, "White River", now, "en", false).body).toMatch(/^Orange\. Until midnight Friday\. /);
  });
  it("in French names the day of its end too, when that isn't today", () => {
    const a = { ...at("replaces", 1, "fr")[0]!, onset: "2026-12-26T00:00:00-05:00", ends: "2026-12-26T13:00:00-05:00" };
    expect(canadaNotification(a, "White River", now, "en", false).body.replaceAll("\u00a0", " ")).toMatch(/^Orange\. Début : samedi à 0 h\. Fin : samedi à 13 h\. /);
  });
  it("says what Android's says (CanadaTextTest.java)", () => {
    const { cases } = JSON.parse(readFileSync(join(__dirname, "../alerting/canada-checks.json"), "utf8")) as { cases: { at: string; place: string; alert: WeatherAlert; title: string; en: string; es: string; level: number; category: string }[] };
    expect(cases.length).toBeGreaterThan(10);
    for (const c of cases) {
      // On a phone there: Etc/GMT+5 is what others call UTC−5.
      vi.stubEnv("TZ", c.alert.sent.endsWith("-03:30") ? "America/St_Johns" : `Etc/GMT+${Number(/-(\d\d):00$/.exec(c.alert.sent)![1])}`);
      for (const lang of ["en", "es"] as const) expect(canadaNotification(c.alert, c.place, Date.parse(c.at), lang, true)).toEqual({ title: c.title, body: c[lang] });
      expect(dangerLevel(c.alert)).toBe(c.level);
      expect(alertCategory(c.alert.event, "eccc")).toBe(c.category);
    }
    // On one from elsewhere it says whose time it is.
    vi.stubEnv("TZ", "America/Vancouver");
    const a = cases[0]!;
    expect(canadaNotification(a.alert, a.place, Date.parse(a.at), "en", true).body).toMatch(/^Orange\. Until Sat 01:00 local time\. /);
    expect(canadaNotification(a.alert, a.place, Date.parse(a.at), "es", true).body).toMatch(/^Orange\. Hasta el sáb a la 01:00 hora local\. /);
    expect(frenchTime(a.alert.ends!, Date.parse(a.at))).toBe("samedi à 1\u00a0h (heure locale)");
    vi.unstubAllEnvs();
  });
  it("leads on Android where it leads on the page, by its color", () => {
    const { leads } = JSON.parse(readFileSync(join(__dirname, "../alerting/canada-checks.json"), "utf8")) as { leads: { alert: WeatherAlert; leads: boolean }[] };
    for (const { alert: a, leads: yes } of leads) {
      const advice = canadaAdvice(a.event, /\w+$/.exec(a.event)![0].toLowerCase(), a.severity);
      expect([advice?.level, slabLevel({ ...a, tags: [], advice }) != null], a.event).toEqual([a.advice?.level, yes]);
    }
  });
  it("in French has no English in it, whatever the app's language", () => {
    for (const lang of ["en", "es"] as const) {
      const fr = canadaNotification(at("replaces", 1, "fr")[0]!, "White River", now, lang, false);
      expect(fr.title).toBe("Avertissement de bourrasques de neige\u00a0: White River");
      expect(fr.body).toMatch(/^Orange\. Début\u00a0: 11\u00a0h\. Fin\u00a0: vendredi à 23\u00a0h\. /);
      expect(fr.body).toContain(". Environnement Canada\u00a0: ");
      expect(fr.body).not.toMatch(/until|hasta|From|Desde/i);
    }
  });
});

it("the language is the one chosen, else the device's first that Canada writes in", () => {
  expect(canadaLangOf(undefined, ["fr-CA", "en-CA"])).toBe("fr");
  expect(canadaLangOf(undefined, ["en-CA", "fr-CA"])).toBe("en");
  expect(canadaLangOf(undefined, ["es-MX", "fr"])).toBe("fr");
  expect(canadaLangOf(undefined, ["es"])).toBe("en");
  expect(canadaLangOf("en", ["fr-CA"])).toBe("en");
});

it("the last list stands in while Canada doesn't answer, as old as it is, and not for long", async () => {
  vi.useFakeTimers({ now: Date.parse(F.times[1]) });
  vi.resetModules();
  let up = true;
  (await import("./upstream")).setUpstreamTransport(async () => {
    if (!up) throw new HttpError("Bad gateway", 502);
    return { features: list(1).features, timeStamp: F.times[1] };
  });
  const feed = (await import("./canada-alerts")).canadaAlertsFeed;
  const [lat, lon] = F.alerts.rain!.at;
  const ask = async (min: number) => {
    vi.setSystemTime(Date.parse(F.times[1]) + min * 60_000);
    const answer = feed.load(new URLSearchParams({ lat: String(lat), lon: String(lon) })).then((r) => [r.alerts.length, r.listChanged], () => "failed");
    await vi.advanceTimersByTimeAsync(2_000);
    return answer;
  };
  const then = "2026-12-24T07:27:18.923Z";
  expect(await ask(0)).toEqual([1, then]);
  up = false;
  expect(await ask(5)).toEqual([1, then]);
  expect(await ask(9)).toBe("failed");
  vi.useRealTimers();
});
