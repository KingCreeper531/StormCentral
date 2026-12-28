import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import checks from "./alerting/reader-checks.json";
import { asAlert, baseRank, HAZARD_COLORS, isUnknownDanger, lacksOutline, messageId, normalizeAlerts, readable, readAlerts } from "./alerts";
import { nearAlerts } from "./near-alerts";
import type { WeatherAlert } from "./api/types";
import { parseStormPolygons } from "./feeds/hazards";
import { openingState, type OpeningInput, type Speaking } from "./opening";
import { inForce, noteNews, packNews, readMessage, type NwsMessage } from "./server/push/news";
import "./i18n/all";
import { translator } from "./i18n/core";
import { slabLevel } from "./warning-advice";
import { warningNotification } from "./alerting/engine";
import { UNIT_PRESETS } from "./weather/units";

const NOW = Date.parse("2026-05-20T22:10:00Z");
const PLACE = { name: "Norman, OK", lat: 35.25, lon: -97.45 };
type Fields = Record<string, unknown>;
type Raw = { id?: string; geometry: unknown; properties: Fields };

function message(set: Fields = {}): Raw {
  const f = JSON.parse(JSON.stringify(checks.base)) as Raw;
  for (const [path, value] of Object.entries(set)) {
    const [name, inner] = path.startsWith("parameters.") ? ["parameters", path.slice(11)] : [path, null];
    const [on, key] = inner ? [f.properties[name!] as Fields, inner] : [f.properties, name!];
    if (value === "(gone)") delete on[key];
    else on[key] = value;
  }
  return f;
}
/** Another warning, for another place, that has to come through whatever its neighbour is like. */
const other = () => ({ ...message({ id: "other", event: "Flash Flood Warning", "parameters.VTEC": "(gone)" }) });

const say = (lang: "en" | "es" = "en"): Speaking => ({ t: translator(lang), units: UNIT_PRESETS.imperial, now: NOW, timeZone: "America/Chicago" }) as Speaking;
const opening = (more: Partial<OpeningInput>, lang?: "en" | "es") => openingState({ place: PLACE, local: [], unknown: false, checkedAt: NOW, ...more } as OpeningInput, say(lang));

interface Check {
  name: string;
  set: Fields;
  event?: string;
  ends?: string | null;
  unknownDanger?: boolean;
  cancelled?: boolean;
  unreadable?: boolean;
}

describe("a message with a field missing, empty or of another kind", () => {
  it.each(checks.cases as unknown as Check[])("$name", (c) => {
    const { alerts, unread } = readAlerts([message(c.set), other()], NOW);
    expect(alerts.some((a) => a.id === "other")).toBe(true);
    const a = alerts.find((x) => x.id !== "other");
    expect(unread).toHaveLength(c.unreadable ? 1 : 0);
    if (c.unreadable || c.cancelled) return void expect(a).toBeUndefined();
    expect(a!.event).toBe(c.event);
    const end = Date.parse(a!.ends ?? a!.expires);
    expect(Number.isNaN(end) ? null : end).toBe(c.ends === null ? null : Date.parse(c.ends!));
    expect(isUnknownDanger(a!.event)).toBe(!!c.unknownDanger);

    // On the page, in a notification, from our server and on the map: every time the warning, and never a time that isn't one.
    const quiet = /test|practice|sunny/i.test(c.event!);
    const o = opening({ local: alerts.filter((x) => x === a) });
    if (!quiet) expect(o.warning?.alert ?? o.rows[0]?.alert).toBe(a);
    const note = warningNotification({ a: a!, event: a!.id, level: 0 }, [a!], { id: "home", ...PLACE } as never, "home", NOW, { settings: { enabled: true }, lang: "en" } as never);
    const m = readMessage(message(c.set) as NwsMessage, NOW);
    expect(m.over).toBe(false);
    const news = noteNews({}, m, NOW)!;
    expect(news.squares!.length).toBeGreaterThan(0);
    const drawn = parseStormPolygons([message(c.set), other()] as never, NOW);
    expect(drawn).toHaveLength(2);
    for (const words of [JSON.stringify(o.warning ?? o.rows), note.title + note.body, packNews(news, NOW)]) expect(words).not.toMatch(/undefined|NaN|Invalid|Until \.|"s":null/);
  });

  it("reads one that has been read already the same way", () => {
    for (const c of checks.cases as unknown as Check[]) {
      const once = readable(message(c.set));
      if (once) expect(asAlert(readable(once)!)).toEqual(asAlert(once));
    }
  });

  it.each([null, undefined, 7, "no message", [], {}, { properties: null }, { properties: [] }, { properties: { event: 3 } }])("one that is %j takes nothing with it, and is counted", (f) => {
    const { alerts, unread } = readAlerts([f, other()], NOW);
    expect(alerts.map((a) => a.id)).toEqual(["other"]);
    expect(unread).toHaveLength(1);
    expect(parseStormPolygons([f, other()] as never, NOW)).toHaveLength(1);
  });

  it("doesn't count one that is over", () => {
    const gone = { event: "(gone)", eventCode: "(gone)", "parameters.VTEC": "(gone)", headline: "(gone)", "parameters.NWSheadline": "(gone)", description: "(gone)" };
    expect(readAlerts([message({ ...gone, messageType: "Cancel" }), message({ ...gone, ends: "2026-05-20T17:00:00-05:00" })], NOW).unread).toEqual([]);
    expect(readAlerts([message(gone)], NOW).unread).toHaveLength(1);
  });

  it("shows no test that came with a question that couldn't leave it out", () => {
    expect(readAlerts([message({ status: "Test" }), message({ status: "Exercise" })], NOW)).toEqual({ alerts: [], unread: [], gone: [] });
    expect(normalizeAlerts([message({ status: "(gone)" })], NOW)).toHaveLength(1);
  });
});

describe("where it is", () => {
  const ring = [[-97.6, 35.1], [-97.3, 35.1], [-97.3, 35.4], [-97.6, 35.1]];
  it.each([
    ["none", undefined], ["null", null], ["no coordinates", { type: "Polygon" }], ["an empty one", { type: "Polygon", coordinates: [] }], ["an empty ring", { type: "Polygon", coordinates: [[]] }],
    ["three points", { type: "Polygon", coordinates: [ring.slice(1)] }], ["words for numbers", { type: "Polygon", coordinates: [ring.map((p) => p.map(String))] }], ["a collection", { type: "GeometryCollection", geometries: [] }], ["a point", { type: "Point", coordinates: [-97, 35] }],
  ])("%s: it stands with its counties, on the page and for the phones there", (_, geometry) => {
    const f = { ...message(), geometry };
    const [a] = normalizeAlerts([f], NOW);
    expect(a).toMatchObject({ geometry: null, areaDesc: "Cleveland, OK" });
    expect(lacksOutline(a!)).toBe(true);
    const o = opening({ local: [a!] });
    expect([o.kind, o.warning!.inside]).toEqual(["red", "It covers the county or zone Norman is in. The exact area isn't given."]);
    expect(opening({ local: [a!] }, "es").warning!.inside).toMatch(/No se indica la zona exacta\.$/);
    // Never as one that is only near.
    expect(nearAlerts([], [a!], PLACE, 100)).toMatchObject([{ inside: true, distanceKm: 0 }]);
    expect(readMessage(f as NwsMessage, NOW).codes).toEqual(["county/OKC027"]);
  });
  it("draws the areas that can be drawn", () => {
    const [a] = normalizeAlerts([{ ...message(), geometry: { type: "MultiPolygon", coordinates: [[ring], [[]]] } }], NOW);
    expect(a!.geometry).toEqual({ type: "MultiPolygon", coordinates: [[ring]] });
  });
  it("takes the counties from the codes where the addresses are missing, and the other way around", () => {
    const zones = (set: Fields) => readable(message(set))!.properties.affectedZones;
    expect(zones({ affectedZones: "(gone)" })).toEqual(["https://api.weather.gov/zones/county/OKC027"]);
    expect(zones({ affectedZones: "(gone)", geocode: { UGC: ["OKZ029"] }, event: "Winter Storm Warning" })).toEqual(["https://api.weather.gov/zones/forecast/OKZ029"]);
    expect(zones({ affectedZones: null, geocode: { UGC: ["OKZ029"] }, event: "Red Flag Warning" })).toEqual(["https://api.weather.gov/zones/fire/OKZ029"]);
    expect(readable(message({ geocode: "(gone)" }))!.properties.geocode).toEqual({ UGC: ["OKC027"] });
  });
  it("only calls it lacking for storms' warnings, which always have one", () => {
    expect(["Winter Storm Warning", "Special Weather Statement", "Flood Watch"].map((event) => lacksOutline({ event, geometry: null }))).toEqual([false, false, false]);
  });
});

it("goes by the same names and codes on Android, the most serious first", () => {
  const java = readFileSync("android/app/src/main/java/io/github/kingcreeper531/stormcentral/AlertReader.java", "utf8");
  const names = [...java.slice(java.indexOf("NAMES = {"), java.indexOf("};")).matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  expect([...names].sort()).toEqual([...Object.keys(HAZARD_COLORS), "Administrative Message", "Test"].sort());
  expect(names.map(baseRank)).toEqual(names.map(baseRank).sort((a, b) => b - a));
  expect(readFileSync("src/lib/alerts.ts", "utf8")).toContain(/CODES = (".*")/.exec(java)![1]);
});

it("knows a message by the same id wherever that stands", () => {
  const id = "urn:oid:2.49.0.1.840.0.abc.001.1";
  expect(messageId(message())).toBe(id);
  expect(messageId(message({ id: "(gone)" }))).toBe(id);
  expect(messageId({ ...message({ id: 4 }), id: undefined })).toBe(id);
  // None at all: still told about once, and apart from another.
  const bare = (set: Fields = {}) => ({ ...message({ id: null, "@id": null, ...set }), id: undefined });
  const ids = [bare(), bare(), bare({ "parameters.VTEC": ["/O.NEW.KOUN.TO.W.0046.260520T2200Z-260520T2245Z/"] })].map((f) => readable(f)!.properties.id);
  expect(ids[0]).toBe(ids[1]);
  expect(ids[0]).not.toBe(ids[2]);
  expect(inForce([bare()].map((f) => readMessage(f as NwsMessage, NOW)))).toHaveLength(1);
});

describe("a danger by a name nobody knows", () => {
  const level = (event: string, more: Partial<WeatherAlert> = {}) => slabLevel({ event, tags: [], severity: "Unknown", ...more });
  it("leads the page, an emergency in red", () => {
    expect([level("Dam Break Emergency"), level("Catastrophic Flood Emergency"), level("Landspout Warning"), level("Flood Watch, now a Warning")]).toEqual(["red", "red", "orange", "orange"]);
  });
  it("changes nothing for names there are, for tests, or for other countries' warnings", () => {
    for (const event of ["Ashfall Warning", "Child Abduction Emergency", "Local Area Emergency", "Winter Storm Warning", "Civil Emergency Message", "Test", "PRACTICE/DEMO WARNING", "Emergency Exercise"]) expect(isUnknownDanger(event), event).toBe(false);
    expect(level("Rainfall Warning", { source: "eccc" })).toBeNull();
  });
});

describe("one that can't be read", () => {
  it("is said, and nothing beside it says that there are none", () => {
    const o = opening({ unread: 1 });
    expect(o).toMatchObject({ kind: "partial", calm: false, noWarnings: null, notice: { title: "A weather alert is out that this app can't read", detail: "See weather.gov.", link: { label: "See weather.gov.", href: "https://forecast.weather.gov/MapClick.php?lat=35.250&lon=-97.450" } } });
    expect(opening({ unread: 1 }, "es").notice).toMatchObject({ title: "Hay una alerta meteorológica que esta app no puede leer", detail: "Consulta weather.gov." });
    expect(opening({}).noWarnings).not.toBeNull();
  });
  it("is said beside a warning that leads", () => {
    const o = opening({ unread: 1, local: normalizeAlerts([message()], NOW) });
    expect(o).toMatchObject({ kind: "red", notice: { link: { label: "See weather.gov." } } });
  });
});

it("Detroit and Windsor: each is told of its own country's service, and of no other", () => {
  const at = (name: string, lat: number, lon: number, more: Partial<OpeningInput>) => openingState({ place: { name, lat, lon }, local: [], unknown: false, checkedAt: NOW, ...more } as OpeningInput, say());
  const detroit = at("Detroit, MI", 42.331, -83.046, { unread: 1 });
  const windsor = at("Windsor, ON", 42.315, -83.036, { covered: false, canada: "unknown", theirAt: NOW });
  expect([detroit.notice!.title, detroit.noWarnings, detroit.calm]).toEqual(["A weather alert is out that this app can't read", null, false]);
  expect(detroit.notice!.link!.href).toBe("https://forecast.weather.gov/MapClick.php?lat=42.331&lon=-83.046");
  expect([windsor.notice!.title, windsor.noWarnings, windsor.calm]).toEqual(["Check Environment Canada", null, false]);
  expect(JSON.stringify(detroit.notice)).not.toMatch(/Canada|weather\.gc/);
  expect(JSON.stringify(windsor.notice)).not.toMatch(/weather\.gov/);
  // With whole lists on both sides neither says a word of it.
  expect(at("Detroit, MI", 42.331, -83.046, {}).noWarnings!.title).toBe("No warnings for Detroit");
  expect(at("Windsor, ON", 42.315, -83.036, { covered: false, canada: "none", theirAt: NOW }).notice!.title).toBe("Environment Canada lists no warnings for Windsor");
});

describe("the country's list", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  it("keeps a storm's warning without its outline apart, and says how many it couldn't read", async () => {
    const now = { sent: new Date().toISOString(), ends: new Date(Date.now() + 9e5).toISOString() };
    const features = [message(now), { ...message({ ...now, id: "bare" }), geometry: null }, { ...message({ ...now, id: "statement", event: "Special Weather Statement" }), geometry: null }, null];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ features }), { status: 200 }));
    const { national } = await import("./feeds/alerts");
    const list = await national();
    expect(list.alerts.map((a) => a.id)).toEqual(["urn:oid:2.49.0.1.840.0.abc.001.1"]);
    expect(list.noOutline!.map((a) => a.id)).toEqual(["bare"]);
    expect(list.unread).toBe(1);
    // On air it's said too, with the place's list or without.
    const { broadcastWarnings } = await import("./broadcast/warnings");
    expect(broadcastWarnings([...list.alerts, ...list.noOutline!], Date.now())).toHaveLength(2);
  });
  it("is asked for without the names when the question with them is refused, on our server alone, and that is noted", async () => {
    const time = { sent: new Date().toISOString(), ends: new Date(Date.now() + 9e5).toISOString() };
    const features = [message({ ...time, event: "TORNADO WARNING" }), message({ ...time, id: "wind", event: "Wind Advisory", "parameters.VTEC": "(gone)" })];
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (urls.push(String(url)), String(url).includes("event=") ? new Response("{}", { status: 400 }) : new Response(JSON.stringify({ features }), { status: 200 })));
    const [{ national }, service] = [await import("./feeds/alerts"), await import("./feeds/weather-service")];
    expect((await national()).alerts.map((a) => a.event)).toEqual(["Tornado Warning"]);
    expect(urls).toHaveLength(2);
    expect(service.questionRefused("country")).toBe(true);
  });
  it("says nothing of either on any other day", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ features: [message({ ends: new Date(Date.now() + 9e5).toISOString() })] }), { status: 200 }));
    const { national } = await import("./feeds/alerts");
    expect(Object.keys(await national()).sort()).toEqual(["alerts", "updated"]);
  });
});

describe("the question for a place, refused", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  /** What the weather service answers, by whether the question has more than the point. */
  async function asked(full: number, bare: number) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      const status = String(url).includes("status=") ? full : bare;
      return new Response(JSON.stringify(status === 200 ? { features: [message({ sent: new Date().toISOString(), ends: new Date(Date.now() + 9e5).toISOString() })] } : { status }), { status });
    });
    const [{ ownList }, service] = [await import("./feeds/alerts"), await import("./feeds/weather-service")];
    return { ask: () => ownList({ lat: 35.25, lon: -97.45 }, 0), urls, service };
  }
  it("is asked once more with the point alone, and that is noted", async () => {
    const { ask, urls, service } = await asked(400, 200);
    expect((await ask()).alerts.map((a) => a.event)).toEqual(["Tornado Warning"]);
    expect(urls.at(-1)).toBe("https://api.weather.gov/alerts/active?point=35.250,-97.450");
    expect(service.questionRefused("place")).toBe(true);
    expect(service.questionRefused("place", Date.now() + 61 * 60_000)).toBe(false);
  });
  it("means a place it doesn't cover when that is refused too, which isn't asked twice each time", async () => {
    delete (globalThis as { __stormcentralWeather?: unknown }).__stormcentralWeather;
    const { ask, urls, service } = await asked(400, 400);
    await expect(ask()).rejects.toMatchObject({ status: 400 });
    expect(urls).toHaveLength(2);
    await expect(ask()).rejects.toMatchObject({ status: 400 });
    expect(urls).toHaveLength(3);
    expect(service.questionRefused("place")).toBe(false);
  });
});
