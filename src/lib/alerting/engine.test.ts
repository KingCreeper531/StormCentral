import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { normalizeAlerts, type RawAlertFeature } from "../alerts";
import { standIns } from "../abroad-hours";
import type { WeatherAlert } from "../api/types";
import type { WarnedList } from "./known-list";
import type { Forecast } from "../api/open-meteo";
import { alertCategory, alertMatchesLevel, checkWarnings, TOLD_KEYS, type EngineIO } from "./engine";
import { checkRules } from "./rules";
import { forPhoneClock, keepLastGood, widgetSnapshot, type WidgetSnapshot } from "./widget";
import { clockAt, clockFromIso, dayKeyAt, endBy, hashId, untilBy } from "./format";
import { detailOf } from "./said";
import { describeRule, firstHit, fromDisplay, METRICS, retype, ruleReach, toDisplay } from "./metrics";
import type { Told } from "./told";
import type { AppNotification, WatchConfig } from "./types";
import stories from "./warning-checks.json";
import { translator } from "../i18n/core";
import { warningName } from "../opening";
import { seaNear } from "../sea-near";

// A phone on the place's own time, as most are.
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

const NOW = Date.parse("2026-05-20T21:00:00Z");

function alert(id: string, event: string, over: Partial<WeatherAlert> = {}): WeatherAlert {
  return {
    id,
    event,
    headline: `${event} issued for Cleveland County`,
    severity: "Extreme",
    urgency: "Immediate",
    certainty: "Observed",
    sent: "2026-05-20T20:50:00Z",
    effective: "2026-05-20T20:50:00Z",
    expires: "2026-05-20T21:45:00Z",
    ends: null,
    areaDesc: "Cleveland, OK",
    sender: "NWS Norman OK",
    description: "",
    instruction: null,
    hazards: {},
    tags: [],
    color: "#ff0000",
    rank: event.includes("Tornado") ? 90 : 50,
    motion: null,
    geometry: null,
    ...over,
  };
}

function fakeIO(alerts: Record<string, WeatherAlert[]>) {
  const kv = new Map<string, string>();
  const sent: AppNotification[] = [];
  const io: EngineIO = {
    now: () => NOW,
    fetchAlerts: async (lat) => alerts[lat.toFixed(2)] ?? [],
    fetchForecast: async () => {
      throw new Error("not needed");
    },
    fetchAir: async () => {
      throw new Error("not needed");
    },
    kvGet: (k) => kv.get(k) ?? null,
    kvSet: (k, v) => void kv.set(k, v),
    notify: (n) => void sent.push(n),
  };
  return { io, kv, sent };
}

const cfg = (over: Partial<WatchConfig["settings"]> = {}): WatchConfig => ({
  settings: { enabled: true, level: "warnings", watchCurrent: true, ...over },
  places: [
    { id: "a", name: "Norman, OK", lat: 35.22, lon: -97.44 },
    { id: "b", name: "Moore, OK", lat: 35.34, lon: -97.49 },
  ],
  rules: [],
  units: { temp: "F", wind: "mph" },
  drone: { altitudeM: 120, profileId: "sub250" },
});

describe("alert levels", () => {
  it("keeps warnings and emergencies, drops tests and (by default) watches", () => {
    expect(alertMatchesLevel(alert("1", "Tornado Warning"), "warnings")).toBe(true);
    expect(alertMatchesLevel(alert("2", "Tornado Watch"), "warnings")).toBe(false);
    expect(alertMatchesLevel(alert("2", "Tornado Watch"), "all")).toBe(true);
    expect(alertMatchesLevel(alert("3", "Test Message"), "all")).toBe(false);
    expect(alertMatchesLevel(alert("4", "Special Weather Statement", { tags: ["TORNADO EMERGENCY"] }), "warnings")).toBe(true);
  });
});

describe("checkWarnings", () => {
  it("notifies once per alert and place, most severe first", async () => {
    const tor = alert("tor", "Tornado Warning", { tags: ["PDS"] });
    const svr = alert("svr", "Severe Thunderstorm Warning");
    const { io, sent } = fakeIO({ "35.22": [svr, tor], "35.34": [tor] });
    const first = await checkWarnings(cfg(), io);
    expect(first.sent.map((n) => n.title)).toEqual(["Tornado Warning: Norman, OK", "Tornado Warning: Moore, OK", "Severe Thunderstorm Warning: Norman, OK"]);
    expect(first.sent[0]!.body).toMatch(/^Take cover now\. Until \S+ PM\. Particularly dangerous situation\. /);
    expect(new Set(sent.map((n) => n.id)).size).toBe(3);
    const again = await checkWarnings(cfg(), io);
    expect(again.sent).toHaveLength(0);
  });

  it("says when one sent ahead of time begins, in the notification and on the widget", async () => {
    const wind = alert("wind", "High Wind Warning", { onset: "2026-05-21T06:00:00-05:00", ends: "2026-05-21T18:00:00-05:00" });
    const { io } = fakeIO({ "35.22": [wind] });
    const { sent } = await checkWarnings(cfg(), io);
    expect(sent[0]!.body).toMatch(/^From Thu 6 AM until 6 PM\. /);
    const flood = alert("flood", "Flood Warning", { onset: "2026-05-22T11:00:00-05:00", expires: "2026-05-21T13:00:00-05:00", description: "UNTIL FURTHER NOTICE" });
    expect((await checkWarnings(cfg(), fakeIO({ "35.22": [flood] }).io)).sent[0]!.body).toMatch(/^From Fri 11 AM\. /);
    const place = cfg().places[0]!;
    const today = { ...wind, id: "today", onset: undefined, ends: "2026-05-20T23:00:00-05:00" };
    expect(widgetSnapshot(place, "F", null, [wind, today], NOW).alert).toMatchObject({ event: "High Wind Warning", zone: "America/Chicago", until: today.ends });
    expect(widgetSnapshot(place, "F", null, [wind], NOW).alert).toMatchObject({ event: "High Wind Warning", zone: "America/Chicago", from: wind.onset, until: wind.ends });
    expect(widgetSnapshot(place, "F", null, [wind], Date.parse(wind.onset!) + 1).alert).toMatchObject({ event: "High Wind Warning", zone: "America/Chicago", until: wind.ends });
  });

  it("stays quiet when disabled but still reports alerts, and skips expired ones", async () => {
    const old = alert("old", "Flash Flood Warning", { expires: "2026-05-20T20:00:00Z" });
    const { io } = fakeIO({ "35.22": [old] });
    const off = await checkWarnings(cfg({ enabled: false }), io);
    expect(off.sent).toHaveLength(0);
    expect(off.alerts.get("a")).toHaveLength(1);
    expect((await checkWarnings(cfg(), io)).sent).toHaveLength(0);
  });

  it("stays quiet for an update of a warning already notified, unless it got more dangerous", async () => {
    const original = alert("urn:1", "Tornado Warning", { tags: ["OBSERVED"] });
    const update = alert("urn:2", "Tornado Warning", { tags: ["OBSERVED"], references: ["urn:1"] });
    const emergency = alert("urn:3", "Tornado Warning", { tags: ["TORNADO EMERGENCY", "OBSERVED"], references: ["urn:2", "urn:1"] });
    const later = alert("urn:4", "Tornado Warning", { tags: ["TORNADO EMERGENCY"], references: ["urn:3"] });
    const one = cfg().places.slice(0, 1);
    const feed: Record<string, WeatherAlert[]> = { "35.22": [original] };
    const { io } = fakeIO(feed);
    expect((await checkWarnings({ ...cfg(), places: one }, io)).sent).toHaveLength(1);
    // NWS replaces the warning with an update (new id): nothing new to say.
    feed["35.22"] = [update];
    expect((await checkWarnings({ ...cfg(), places: one }, io)).sent).toHaveLength(0);
    // Upgraded to a tornado emergency: say so.
    feed["35.22"] = [emergency];
    const up = (await checkWarnings({ ...cfg(), places: one }, io)).sent;
    expect(up).toHaveLength(1);
    expect(up[0]!.title).toBe("Tornado Emergency: Norman, OK");
    expect(up[0]!.body).toMatch(/^Take cover now\. Until \S+ PM\. Tornado observed\. /);
    // Updated again at the same level: quiet.
    feed["35.22"] = [later];
    expect((await checkWarnings({ ...cfg(), places: one }, io)).sent).toHaveLength(0);
    // A different warning is still news.
    feed["35.22"] = [alert("urn:9", "Tornado Warning")];
    expect((await checkWarnings({ ...cfg(), places: one }, io)).sent).toHaveLength(1);
  });

  it("caps a burst at five notifications and names the rest in one more", async () => {
    const places = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `Town ${i}`, lat: 30 + i, lon: -97 }));
    const feed = Object.fromEntries(places.map((p, i) => [p.lat.toFixed(2), i < 7 ? [alert("tor", "Tornado Warning")] : [alert("svr", "Severe Thunderstorm Warning"), alert("tor", "Tornado Warning")]]));
    const { io } = fakeIO(feed);
    const { sent } = await checkWarnings({ ...cfg(), places }, io);
    expect(sent.slice(0, 5).map((n) => n.title)).toEqual([0, 1, 2, 3, 4].map((i) => `Tornado Warning: Town ${i}`));
    expect(sent.slice(5).map((n) => [n.title, n.body])).toEqual([["4 more warnings for your places", "Tornado Warning: Town 5; Town 6; Town 7. Severe Thunderstorm Warning: Town 7."]]);
    // Told, not queued for the next check.
    expect((await checkWarnings({ ...cfg(), places }, io)).sent).toHaveLength(0);
  });

  it("tells about a place once when it's both selected and saved", async () => {
    const here = { id: "current", name: "Norman, OK", lat: 35.222, lon: -97.439 };
    const saved = { id: "s", name: "Norman, OK", lat: 35.2226, lon: -97.4395 };
    const feed: Record<string, WeatherAlert[]> = { "35.22": [alert("tor", "Tornado Warning")] };
    expect((await checkWarnings({ ...cfg(), places: [here, saved] }, fakeIO(feed).io)).sent).toHaveLength(1);
    // Saved after it was told about the selected location, and taken off the list again: it's known, and makes no second sound.
    const { io } = fakeIO(feed);
    const replaced = vi.fn();
    io.replace = replaced;
    const [first] = (await checkWarnings({ ...cfg(), places: [here] }, io)).sent;
    for (const places of [[here, { ...here, id: "s" }], [here], [{ ...here, name: "Home", id: "t" }]]) expect((await checkWarnings({ ...cfg(), places }, io)).sent).toEqual([]);
    // Its notification goes on under the new name, silently.
    expect(replaced).toHaveBeenLastCalledWith(first!.id, expect.objectContaining({ id: first!.id, title: "Tornado Warning: Home" }), expect.anything());
    // A worse one makes itself heard.
    feed["35.22"] = [alert("tor", "Tornado Warning", { tags: ["TORNADO EMERGENCY"] })];
    expect((await checkWarnings({ ...cfg(), places: [here, { ...here, id: "s" }] }, io)).sent).toHaveLength(1);
    // Not watching the selected location: only the saved places.
    expect((await checkWarnings({ ...cfg({ watchCurrent: false }), places: [here] }, fakeIO(feed).io)).sent).toHaveLength(0);
  });

  it("tells of both sides of a border, though they're less than a kilometer apart", async () => {
    const ny = { id: "current", name: "Niagara Falls, New York", lat: 43.0945, lon: -79.0567, country: "US" };
    const ontario = { id: "o", name: "Niagara Falls, Canada", lat: 43.1001, lon: -79.0657, country: "CA" };
    const feed: Record<string, WeatherAlert[]> = { "43.09": [alert("tor", "Tornado Warning")] };
    const titles = async (places: WatchConfig["places"]) => (await checkWarnings({ ...cfg(), places }, fakeIO(feed).io)).sent.map((n) => n.title);
    expect(await titles([ny, ontario])).toEqual(["Tornado Warning: Niagara Falls, New York"]);
    // Also for places from before the country was kept.
    expect(await titles([ny, ontario].map((p) => ({ ...p, country: undefined })))).toEqual(["Tornado Warning: Niagara Falls, New York"]);
  });

  it("tells a saved place of a warning that My location was only told of elsewhere, once it's extended to there", async () => {
    const home = { id: "home", name: "Home", lat: 35.2226, lon: -97.4395 };
    const at = (lat: number, lon: number) => ({ id: "current", name: "My location", lat, lon });
    const work = at(35.61, -97.6);
    const hurricane = alert("hu", "Hurricane Warning", { vtec: "/O.NEW.KOUN.HU.W.0001.260520T2100Z-260522T2200Z/", expires: "2026-05-22T17:00:00-05:00" });
    const feed: Record<string, WeatherAlert[]> = { "35.61": [hurricane] };
    const { io } = fakeIO(feed);
    const names = async (places: WatchConfig["places"]) => (await checkWarnings({ ...cfg(), places }, io)).sent.map((n) => n.title);
    expect(await names([work, home])).toEqual(["Hurricane Warning: My location"]);
    // In the evening they're one spot, and the warning is only at work.
    const evening = [at(35.2226, -97.4395), home];
    expect(await names(evening)).toEqual([]);
    feed["35.22"] = [{ ...hurricane, id: "hu2", vtec: "/O.EXA.KOUN.HU.W.0001.260520T2100Z-260522T2200Z/" }];
    expect(await names(evening)).toEqual(["Hurricane Warning: Home"]);
  });

  it("has a notification of its own for each of two places less than a kilometer apart", async () => {
    // 500 m, and to two decimals the same spot.
    const home = { id: "home", name: "Home", lat: 35.2201, lon: -97.4351 };
    const here = { id: "current", name: "My location", lat: 35.2201, lon: -97.4405 };
    const { io } = fakeIO({});
    const on = [alert("tor", "Tornado Warning", { vtec: "/O.NEW.KOUN.TO.W.0051.260520T2050Z-260520T2145Z/" })];
    let [there, atHome] = [on, on];
    io.fetchAlerts = async (_, lon) => (lon === home.lon ? atHome : there);
    io.listAt = () => listAt;
    let listAt = NOW;
    const screen = new Map<number, string>();
    io.replace = (id, n) => void (screen.has(id) && (n ? screen.set(id, n.title) : screen.delete(id)));
    const check = async () => {
      for (const n of (await checkWarnings({ ...cfg(), places: [here, home] }, io)).sent) screen.set(n.id, n.title);
      listAt += 60_000;
      return [...screen.values()].sort();
    };
    const both = ["Tornado Warning: Home", "Tornado Warning: My location"];
    for (let i = 0; i < 3; i++) expect(await check()).toEqual(both);
    // My location is out of it: Home's stays.
    there = [];
    await check();
    expect(await check()).toEqual(["Tornado Warning: Home"]);
    atHome = [];
    await check();
    expect(await check()).toEqual([]);
  });

  it("still tells of a warning at a second place that has its own spot, after the first was told", async () => {
    const [a, b] = [{ id: "a", name: "A", lat: 35.2201, lon: -97.4401 }, { id: "b", name: "B", lat: 35.2249, lon: -97.4351 }];
    const { io } = fakeIO({ "35.22": [alert("tor", "Tornado Warning")] });
    await checkWarnings({ ...cfg(), places: [a] }, io);
    expect((await checkWarnings({ ...cfg(), places: [a, b] }, io)).sent.map((n) => n.title)).toEqual(["Tornado Warning: B"]);
  });

  it("uses the 24-hour clock when that's chosen", async () => {
    const tor = alert("tor", "Tornado Warning", { expires: "2026-05-20T16:45:00-05:00" });
    const one = cfg().places.slice(0, 1);
    expect((await checkWarnings({ ...cfg(), places: one, clock: "24" }, fakeIO({ "35.22": [tor] }).io)).sent[0]!.body).toMatch(/^Take cover now\. Until 16:45\. /);
    expect((await checkWarnings({ ...cfg(), places: one, clock: "24", lang: "es" }, fakeIO({ "35.22": [tor] }).io)).sent[0]!.body).toMatch(/^Refúgiate ahora\. Hasta las 16:45\.$/);
  });
});

interface Story {
  name: string;
  level?: WatchConfig["settings"]["level"];
  noted?: Told;
  messages: Record<string, RawAlertFeature["properties"]>;
  says?: Record<string, string>;
  called?: Record<string, string>;
  checks: { at: string; places: Record<string, string[]>; tells: Record<string, string[]>; adds?: Record<string, Record<string, string>> }[];
}

describe("warnings for the example's place (Android says the same: WarningRulesTest.java)", () => {
  const example = [{ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44, example: true as const }];
  const ends = { expires: "2026-05-20T16:45:00-05:00", headline: "For Cleveland County" };
  const says = async (alerts: WeatherAlert[], lang: "en" | "es" = "en") => (await checkWarnings({ ...cfg(), settings: { ...cfg().settings, watchCurrent: true }, places: example, lang }, fakeIO({ "35.22": alerts }).io)).sent.map((n) => `${n.title} | ${n.body}`);
  it("name it first, say what to do to whoever is there, and ask", async () => {
    expect(await says([alert("t", "Tornado Warning", ends)])).toEqual(["Norman, OK: Tornado Warning | Until 4:45 PM. If you're there: take cover now. For Cleveland County. Is this your place? Say where you are."]);
    expect(await says([alert("t", "Tornado Warning", ends)], "es")).toEqual(["Norman, OK: Aviso de tornado | Hasta las 4:45 p. m. Si estás ahí: refúgiate ahora. ¿Es este tu lugar? Di dónde estás."]);
    expect(await says([alert("f", "Flash Flood Warning", ends)])).toEqual([expect.stringContaining(" If you're there: move to higher ground now. ")]);
    expect(await says([alert("w", "High Wind Warning", ends)])).toEqual(["Norman, OK: High Wind Warning | Until 4:45 PM. For Cleveland County. Is this your place? Say where you are."]);
  });
  it("say only what goes for both when there are two dangers", async () => {
    for (const text of await says([alert("t", "Tornado Warning", ends), alert("f", "Flash Flood Warning", ends)])) {
      expect(text).toContain(" also in effect. ");
      expect(text).not.toContain("If you're there");
    }
  });
  it("aren't for one of \"your places\", however many there are", async () => {
    const texts = await says(Array.from({ length: 7 }, (_, i) => alert(`t${i}`, "Tornado Warning", ends)));
    expect(texts.at(-1)).toMatch(/^2 more warnings \| /);
    expect(texts.join()).not.toContain("your places");
  });
});

describe("which warnings are news (Android runs the same list: WarningRulesTest.java)", () => {
  const places = [
    { id: "home", name: "Home", lat: 40.1, lon: -96.1 },
    { id: "cabin", name: "Cabin", lat: 45.2, lon: -94.5 },
  ];
  it.each([...stories.real, ...stories.made] as unknown as Story[])("$name", async ({ messages, checks, says = {}, called = {}, level = "warnings", noted }) => {
    const { io, sent, kv } = fakeIO({});
    if (noted) TOLD_KEYS.forEach((key, i) => kv.set(key, JSON.stringify([noted.ends, noted.levels][i])));
    const told: object[] = [];
    const expected: object[] = [];
    const screen = new Map<number, AppNotification>();
    const send = io.notify;
    io.notify = (n) => {
      screen.set(n.id, n);
      return send(n);
    };
    io.replace = (id, n) => void (screen.has(id) && (n ? screen.set(id, n) : screen.delete(id)));
    for (const { at, places: listed, tells, adds = {} } of checks) {
      for (const now of [Date.parse(at), Date.parse(at) + 60_000]) {
        io.now = () => now;
        io.fetchAlerts = async (lat) => {
          const { id } = places.find((p) => p.lat === lat)!;
          return normalizeAlerts((listed[id] ?? []).map((m) => ({ geometry: null, properties: messages[m]! })), now);
        };
        const before = sent.length;
        await checkWarnings({ ...cfg({ level }), places }, io);
        told.push(...sent.slice(before).map(({ title, body }) => ({ now, title, body })));
        for (const p of places) {
          const says = [...screen.values()].filter((n) => n.title.endsWith(`: ${p.name}`)).flatMap((n) => {
            // Where to shelter stands first, the other warning's name after the times.
            const other = /(?:Until|From) .*? ((?:Flash Flood|Tornado) (?:Warning|Emergency) also in effect\.)/.exec(n.body)?.[1];
            return other ? [`${other} ${/^(?:Take cover now\. )?((?:Lowest|Shelter on the lowest) floor .*?\.) /.exec(n.body)?.[1]}`] : [];
          });
          expect(says.sort(), `${at}, ${p.name}`).toEqual(Object.values(adds[p.id] ?? {}).sort());
        }
      }
      for (const p of places) {
        for (const name of tells[p.id] ?? []) {
          const m = messages[name]!;
          // Of a river's flood the advice stands there. (What it takes from the bulletin: said.test.ts.)
          const detail = m.event === "Flood Warning" && /\* WHAT/.test(m.description ?? "") ? "Never drive or walk through water on a road." : detailOf(normalizeAlerts([{ geometry: null, properties: m }], Date.parse(at))[0]!);
          expected.push({ now: Date.parse(at), title: `${called[name] ?? m.event}: ${p.name}`, body: expect.stringContaining(detail.slice(0, 40)) });
          const said = says[name];
          if (said != null) expect(told.at(expected.length - 1), name).toMatchObject({ body: expect.stringMatching(new RegExp(`^(?:${said && `${said} `}(?:Until|From) |(?:Take cover now|Move to higher ground now|Stay inside\\. Don't drive)\\. (?:.* around .*\\. )?Until .*? [AP]M(?: UTC)?\\.${said && ` ${said}`})`)) });
        }
      }
    }
    expect(told).toEqual(expected);
  });
});

describe("several gauges", () => {
  const at = (n: number, where: string, level: string) =>
    alert(`f${n}`, "Flood Warning", { rank: { Minor: 58, Moderate: 60, Major: 86 }[level], description: `* WHAT...${level} flooding is forecast.\n\n* WHERE...${where}.`, vtec: `/O.NEW.KPHI.FL.W.00${n}.000000T0000Z-000000T0000Z/` });
  const [falls, brook, ramapo] = [at(18, "Passaic River at Little Falls", "Moderate"), at(12, "Passaic River at Pine Brook", "Major"), at(15, "Ramapo River near Mahwah", "Minor")];
  const one = cfg().places.slice(0, 1);
  it("are told with one sound, the worst first, and each stays its own", async () => {
    const { io, sent } = fakeIO({ "35.22": [falls, ramapo, brook] });
    await checkWarnings({ ...cfg(), places: one }, io);
    expect(sent.map((n) => [/: (.*?)\./.exec(n.body)?.[1], !!n.silent])).toEqual([["Passaic River at Pine Brook", false], ["Passaic River at Little Falls", true], ["Ramapo River near Mahwah", true]]);
    expect(sent[0]!.body).toMatch(/^Major flooding forecast: Passaic River at Pine Brook\. .* Never drive or walk through water on a road\.$/);
  });
  it("are heard again where one gets worse than what was told", async () => {
    const { io, sent } = fakeIO({ "35.22": [falls] });
    await checkWarnings({ ...cfg(), places: one }, io);
    io.fetchAlerts = async () => [falls, brook];
    await checkWarnings({ ...cfg(), places: one }, io);
    expect(sent.map((n) => !!n.silent)).toEqual([false, false]);
  });
});

describe("a tornado warning and a flash flood warning for the same place", () => {
  const both = (...tags: string[]) => ({ "35.22": [alert("tor", "Tornado Warning", { tags: ["OBSERVED"], expires: "2026-05-20T16:45:00-05:00" }), alert("ff", "Flash Flood Warning", { tags, expires: "2026-05-20T18:45:00-05:00" })] });
  const one = cfg().places.slice(0, 1);

  it("says it in Spanish, as Android does", async () => {
    const { sent } = await checkWarnings({ ...cfg(), places: one, lang: "es" }, fakeIO(both("FLASH FLOOD EMERGENCY")).io);
    expect(sent.map((n) => n.body)).toEqual([
      expect.stringMatching(/^Refúgiate ahora\. Piso más bajo que siga seco, lejos de ventanas\. Hasta .* También vigente: Emergencia de inundaciones repentinas\.$/),
      expect.stringMatching(/^Refúgiate en el piso más bajo que siga seco\. Hasta .* También vigente: Aviso de tornado\.$/),
    ]);
  });

  it("names an emergency sent in another kind of alert, but nothing for a watch", async () => {
    const tor = alert("tor", "Tornado Warning");
    const bodyBeside = async (event: string) => (await checkWarnings({ ...cfg({ categories: { flood: false, tropical: false } }), places: one }, fakeIO({ "35.22": [tor, alert("o", event, { tags: ["FLASH FLOOD EMERGENCY"] })] }).io)).sent[0]!.body;
    expect(await bodyBeside("Hurricane Local Statement")).toContain("Flash Flood Emergency also in effect. ");
    expect(await bodyBeside("Flash Flood Watch")).not.toContain("also in effect");
  });

  it("says it too when only one of them is asked for", async () => {
    const { sent } = await checkWarnings({ ...cfg({ categories: { flood: false } }), places: one }, fakeIO(both()).io);
    expect(sent.map((n) => n.body)).toEqual([expect.stringMatching(/^Take cover now\. Lowest floor that stays dry, away from windows\. Until 4:45 PM\. Tornado observed\. Flash Flood Warning also in effect\. /)]);
  });
});

describe("notifications that are still showing", () => {
  const at = (id: string, over: Partial<WeatherAlert> = {}) => alert(id, "Tornado Warning", { vtec: "/O.CON.KOUN.TO.W.0045.000000T0000Z-260520T2145Z/", ends: "2026-05-20T16:45:00-05:00", ...over });
  /** One place, and what's on its screen. */
  function phone(first: WeatherAlert[]) {
    const feed: { list: WeatherAlert[] | Error } = { list: first };
    const { io, sent } = fakeIO({});
    const screen = new Map<number, string>();
    io.fetchAlerts = async () => {
      if (feed.list instanceof Error) throw feed.list;
      return feed.list;
    };
    // Each list is two minutes newer than the one before.
    let listed = NOW;
    io.listAt = () => (listed += 120_000);
    const show = io.notify;
    io.notify = (n) => {
      screen.set(n.id, `${n.title} | ${n.body}`);
      return show(n);
    };
    io.replace = (id, n) => {
      if (!n) screen.delete(id);
      else if (screen.has(id)) screen.set(id, `${n.title} | ${n.body}`);
    };
    const check = async (list: WeatherAlert[] | Error) => {
      feed.list = list;
      await checkWarnings({ ...cfg(), places: cfg().places.slice(0, 1) }, io);
      return [...screen.values()].map((s) => s.replace(/ Tornado Warning issued.*/, ""));
    };
    return { check, sent, screen, io };
  }

  it("say when it ends now, without another sound", async () => {
    const { check, sent } = phone([]);
    expect(await check([at("1")])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 4:45 PM."]);
    expect(await check([at("2", { ends: "2026-05-20T17:15:00-05:00" })])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 5:15 PM."]);
    expect(sent).toHaveLength(1);
  });

  it("take on another name for the same kind of alert without telling anew, as after an update of the app that words it differently", async () => {
    const { io, sent } = phone([]);
    const names = new Map<number, string[]>();
    io.replace = (id, n) => void (n && names.set(id, [...(names.get(id) ?? []), n.title]));
    io.fetchAlerts = async () => [at("1")];
    const place = { ...cfg(), places: cfg().places.slice(0, 1) };
    await checkWarnings(place, io);
    await checkWarnings({ ...place, lang: "es" }, io);
    expect(sent.map((n) => n.title)).toEqual(["Tornado Warning: Norman, OK"]);
    expect(names.get(sent[0]!.id)).toEqual(["Tornado Warning: Norman, OK", "Aviso de tornado: Norman, OK"]);
  });

  it("go away when the warning is over or has left the place, but not because it couldn't be asked about", async () => {
    const { check, sent } = phone([]);
    await check([at("1")]);
    expect(await check(new Error("offline"))).toHaveLength(1);
    expect(await check([at("2", { vtec: "/O.CAN.KOUN.TO.W.0045.000000T0000Z-260520T2145Z/" })])).toEqual([]);
    expect(sent).toHaveLength(1);
    const gone = phone([]);
    await gone.check([at("1")]);
    await gone.check([]);
    expect(await gone.check([])).toEqual([]);
  });

  it("stay through the gap between a warning's two messages, until a second whole list a minute newer lacks it too", async () => {
    const { check, io, sent } = phone([]);
    const list = (min: number, alerts: WeatherAlert[]) => {
      io.listAt = () => NOW + min * 60_000;
      return check(alerts);
    };
    await list(0, [at("1")]);
    expect(await list(1, [])).toHaveLength(1);
    expect(await list(2, [at("2")])).toHaveLength(1);
    // Listed since: this counts anew. The same list again, one a little newer, or one of no known time isn't a second one.
    for (const min of [3, 3, 3.9, NaN]) expect(await list(min, [])).toHaveLength(1);
    expect(await list(4, [])).toEqual([]);
    expect(sent).toHaveLength(1);
  });

  it("come back with a sound when a tornado warning is extended as it ends: a list that's a minute old still had it ending", async () => {
    const { check, io, sent } = phone([]);
    await check([at("1")]);
    io.now = () => Date.parse("2026-05-20T16:46:00-05:00");
    expect(await check([at("1")])).toEqual([]);
    const extended = at("2", { ends: "2026-05-20T17:30:00-05:00" });
    expect(await check([extended])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 5:30 PM."]);
    expect(await check([extended])).toHaveLength(1);
    expect(sent).toHaveLength(2);
  });

  it("sound once for an extended warning that was closed by hand, though one of the servers still has the old end", async () => {
    const { check, io, screen, sent } = phone([]);
    const extended = at("2", { ends: "2026-05-20T17:30:00-05:00" });
    await check([at("1")]);
    await check([extended]);
    screen.clear();
    for (let min = 46; min < 60; min += 2) {
      io.now = () => Date.parse(`2026-05-20T16:${min}:00-05:00`);
      await check([min % 4 ? at("1") : extended]);
    }
    expect(sent).toHaveLength(1);
  });

  it("aren't forgotten while the browser leaves them up, being newer than the list that lacks them", async () => {
    const { check, io, screen, sent } = phone([]);
    await check([at("1")]);
    const takeDown = io.replace!;
    io.replace = () => false;
    const cancelled = at("2", { vtec: "/O.CAN.KOUN.TO.W.0045.000000T0000Z-260520T2145Z/" });
    await check([cancelled]);
    expect(screen.size).toBe(1);
    io.replace = takeDown;
    expect(await check([cancelled])).toEqual([]);
    expect(sent).toHaveLength(1);
  });

  it("stay when a message has run out before the event has, and go at its end, or when a message ends it", async () => {
    const wind = (id: string, action: string, over: Partial<WeatherAlert> = {}) => alert(id, "High Wind Warning", { vtec: `/O.${action}.KOUN.HW.W.0003.260520T2050Z-260521T0300Z/`, expires: "2026-05-20T16:30:00-05:00", ends: "2026-05-20T22:00:00-05:00", ...over });
    const { check } = phone([]);
    expect(await check([wind("1", "NEW")])).toHaveLength(1);
    expect(await check([])).toHaveLength(1);
    expect(await check([wind("2", "CON")])).toHaveLength(1);
    expect(await check([wind("3", "CAN")])).toHaveLength(0);
    const later = phone([]);
    await later.check([wind("1", "NEW")]);
    later.io.now = () => Date.parse("2026-05-20T22:01:00-05:00");
    expect(await later.check([])).toHaveLength(0);
  });

  it("make way for the one about its getting worse, and stay as that when it's lowered again", async () => {
    const { check, sent } = phone([]);
    await check([at("1")]);
    expect(await check([at("2", { tags: ["OBSERVED"] })])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    expect(await check([at("3")])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 4:45 PM."]);
    expect(sent).toHaveLength(2);
  });

  it("get an emergency's name without telling about it again: one shown by an app from before, and one that's lowered", async () => {
    const { check, screen, sent } = phone([]);
    const emergency = { tags: ["TORNADO EMERGENCY", "OBSERVED"] };
    expect(await check([at("1", emergency)])).toEqual(["Tornado Emergency: Norman, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    const [id] = screen.keys();
    screen.set(id!, "Tornado Warning: Norman, OK | Tornado emergency, Observed. Until 4:45 PM.");
    expect(await check([at("2", emergency)])).toEqual(["Tornado Emergency: Norman, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    expect(await check([at("3", { tags: ["OBSERVED"] })])).toEqual(["Tornado Warning: Norman, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    expect(sent).toHaveLength(1);
  });

  /** "My location", and maybe the first place saved by its side. */
  const moved = (name: string, lat: number, lon: number, saved?: { name: string; lat: number; lon: number }) => ({ ...cfg(), places: [{ id: "current", name, lat, lon }, ...(saved ? [{ id: "s", ...saved }] : [])] });
  const norman = { name: "Norman, OK", lat: 35.22, lon: -97.44 };

  it("are found again after \"My location\" moved on: say the new end there, make way for a worse one, stay outside the warning and go at its end", async () => {
    const { io, screen, sent } = phone([]);
    const go = async (list: WeatherAlert[], name: string, lat: number, lon: number) => {
      io.fetchAlerts = async () => list;
      await checkWarnings(moved(name, lat, lon), io);
      return [...screen.values()].map((s) => s.replace(/ Tornado Warning issued.*/, ""));
    };
    await go([at("1")], "Norman, OK", 35.22, -97.44);
    expect(await go([at("2", { ends: "2026-05-20T17:15:00-05:00" })], "Moore, OK", 35.34, -97.49)).toEqual(["Tornado Warning: Moore, OK | Take cover now. Until 5:15 PM."]);
    expect(await go([at("3", { tags: ["OBSERVED"] })], "Edmond, OK", 35.65, -97.48)).toEqual(["Tornado Warning: Edmond, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    expect(sent).toHaveLength(2);
    // Out of it and back in: it would never be told about again, so it's still there.
    for (let i = 0; i < 2; i++) expect(await go([], "Dallas, TX", 32.78, -96.8)).toHaveLength(1);
    expect(await go([at("3", { tags: ["OBSERVED"] })], "Moore, OK", 35.34, -97.49)).toEqual(["Tornado Warning: Moore, OK | Take cover now. Until 4:45 PM. Tornado observed."]);
    expect(sent).toHaveLength(2);
    io.now = () => Date.parse("2026-05-20T17:16:00-05:00");
    expect(await go([], "Dallas, TX", 32.78, -96.8)).toEqual([]);
  });

  it("stay through the gap between two messages also at the spot \"My location\" has come back to", async () => {
    const { io, screen } = phone([]);
    const go = async (list: WeatherAlert[], at: { name: string; lat: number; lon: number }) => {
      io.fetchAlerts = async () => list;
      await checkWarnings(moved(at.name, at.lat, at.lon), io);
      return screen.size;
    };
    await go([at("1")], norman);
    for (let i = 0; i < 3; i++) expect(await go([], { name: "Dallas, TX", lat: 32.78, lon: -96.8 })).toBe(1);
    // Back, and this list came between them. The second without it, though, means that it's over.
    expect(await go([], norman)).toBe(1);
    expect(await go([], norman)).toBe(0);
  });

  it("go once a warning is cancelled, also when \"My location\" keeps hopping between two squares of the map", async () => {
    const { io, screen } = phone([]);
    const go = async (list: WeatherAlert[], at: { name: string; lat: number; lon: number }) => {
      io.fetchAlerts = async () => list;
      await checkWarnings(moved(at.name, at.lat, at.lon), io);
      return screen.size;
    };
    const step = { ...norman, lat: 35.23 };
    await go([at("1")], norman);
    expect(await go([], norman)).toBe(1);
    expect(await go([], step)).toBe(1);
    expect(await go([], norman)).toBe(0);
  });

  it("stay with a spot that was saved before \"My location\" moved on", async () => {
    const { io, screen } = phone([]);
    io.fetchAlerts = async (lat) => (lat === norman.lat ? [at("1")] : []);
    await checkWarnings(moved(norman.name, norman.lat, norman.lon), io);
    await checkWarnings(moved(norman.name, norman.lat, norman.lon, norman), io);
    await checkWarnings(moved("Dallas, TX", 32.78, -96.8, norman), io);
    await checkWarnings(moved("Dallas, TX", 32.78, -96.8, norman), io);
    expect(screen.size).toBe(1);
    io.fetchAlerts = async () => [];
    for (let i = 0; i < 2; i++) await checkWarnings(moved("Dallas, TX", 32.78, -96.8, norman), io);
    expect(screen.size).toBe(0);
  });

  it("stay away once they were closed", async () => {
    const { check, screen } = phone([]);
    await check([at("1")]);
    screen.clear();
    expect(await check([at("2", { ends: "2026-05-20T17:15:00-05:00" })])).toEqual([]);
  });

  it("aren't taken down for a warning the settings no longer ask for", async () => {
    const { check } = phone([]);
    await check([at("1"), at("2", { event: "Tornado Warning", id: "other", vtec: "/O.NEW.KOUN.TO.W.0046.260520T2050Z-260520T2145Z/" })]);
    expect(await check([at("1"), at("3", { vtec: "/O.CON.KOUN.TO.W.0046.000000T0000Z-260520T2145Z/", event: "Tornado Watch" })])).toHaveLength(2);
  });
});

describe("noting what was told", () => {
  const HOME = "35.22";
  const tornado = alert("a1", "Tornado Warning", { vtec: "/O.NEW.KOUN.TO.W.0045.260520T2050Z-260520T2145Z/" });

  it("waits until it's shown: one the device refused is told about by the next check, also when it only got worse", async () => {
    const { io, sent } = fakeIO({ [HOME]: [tornado] });
    const show = io.notify;
    for (const refuse of [() => false, async () => false, () => Promise.reject(new Error("no permission"))]) {
      io.notify = refuse;
      expect((await checkWarnings(cfg(), io)).sent).toEqual([]);
    }
    io.notify = show;
    expect((await checkWarnings(cfg(), io)).sent).toHaveLength(1);
    const worse = alert("a2", "Tornado Warning", { tags: ["TORNADO EMERGENCY"], vtec: "/O.CON.KOUN.TO.W.0045.000000T0000Z-260520T2145Z/" });
    io.fetchAlerts = async (lat) => (lat.toFixed(2) === HOME ? [worse] : []);
    io.notify = () => false;
    await checkWarnings(cfg(), io);
    io.notify = show;
    await checkWarnings(cfg(), io);
    await checkWarnings(cfg(), io);
    expect(sent).toHaveLength(2);
    // A new notification rather than a quiet change to the first.
    expect(sent[1]!.id).not.toBe(sent[0]!.id);
  });

  it("happens after each one, and an app closed just before it shows the same notification again", async () => {
    const { io, sent, kv } = fakeIO({ [HOME]: [tornado, alert("b1", "Flash Flood Warning", { vtec: "/O.NEW.KOUN.FF.W.0007.260520T2050Z-260520T2145Z/" })] });
    const saves: (string | null)[] = [];
    const show = io.notify;
    io.notify = (n) => {
      saves.push(kv.get(TOLD_KEYS[0]) ?? null);
      return show(n);
    };
    await checkWarnings(cfg(), io);
    expect(saves[0]).toBeNull();
    expect(saves[1]).toContain("2026.KOUN.TO.W.0045@");
    kv.clear();
    await checkWarnings(cfg(), io);
    expect(sent.slice(2).map((n) => n.id)).toEqual(sent.slice(0, 2).map((n) => n.id));
  });

  it("is forgotten two days after the end", async () => {
    const { io, kv } = fakeIO({ [HOME]: [tornado] });
    await checkWarnings(cfg(), io);
    io.fetchAlerts = async () => [];
    const end = Date.parse(tornado.expires);
    for (const [hours, left] of [[47, true], [49, false]] as const) {
      io.now = () => end + hours * 3_600_000;
      await checkWarnings(cfg(), io);
      expect(kv.get(TOLD_KEYS[0])!.includes("KOUN.TO.W.0045")).toBe(left);
    }
    expect(TOLD_KEYS.map((k) => kv.get(k))).toEqual(["{}", "{}", "{}", "{}", "{}", "{}", "{}"]);
  });
});

describe("warning types", () => {
  it("groups NWS events", () => {
    expect(alertCategory("Tornado Warning")).toBe("tornado");
    expect(alertCategory("Flash Flood Warning")).toBe("flood");
    expect(alertCategory("Hurricane Warning")).toBe("tropical");
    expect(alertCategory("Winter Storm Warning")).toBe("winter");
    expect(alertCategory("Red Flag Warning")).toBe("fire");
    expect(alertCategory("High Wind Warning")).toBe("wind");
    expect(alertCategory("Dense Fog Advisory")).toBe("other");
  });

  it("words warnings in the configured language", async () => {
    const tor = alert("tor", "Tornado Warning", { tags: ["PDS", "TORNADO POSSIBLE"], expires: "2026-05-20T16:45:00-05:00" });
    const { io } = fakeIO({ "35.22": [tor] });
    const [n] = (await checkWarnings({ ...cfg(), places: cfg().places.slice(0, 1), lang: "es" }, io)).sent;
    expect(n!.title).toBe("Aviso de tornado: Norman, OK");
    expect(n!.body).toMatch(/^Refúgiate ahora\. Hasta las 4:45 p\. m\. Situación particularmente peligrosa\. Posible tornado\.$/);
  });

  it("skips muted types", async () => {
    const { io } = fakeIO({ "35.22": [alert("tor", "Tornado Warning"), alert("ff", "Flash Flood Warning")] });
    const c = cfg({ categories: { flood: false } });
    expect((await checkWarnings(c, io)).sent.map((n) => n.title)).toEqual(["Tornado Warning: Norman, OK"]);
  });
});

describe("checkRules", () => {
  it("ignores rules for unknown places without fetching", async () => {
    const { io } = fakeIO({});
    const c = { ...cfg(), rules: [{ id: "r", placeId: "gone", metric: "temp" as const, op: "above" as const, value: 0, hours: 24, enabled: true }] };
    expect((await checkRules(c, io)).sent).toHaveLength(0);
  });

  it("one the device refused comes with the next check", async () => {
    const time = Array.from({ length: 24 }, (_, i) => Math.floor(NOW / 3_600_000) * 3600 + i * 3600);
    const { io } = fakeIO({});
    io.fetchForecast = async () => ({ utcOffsetSeconds: -18_000, hourly: { time, temp: time.map(() => 30) }, daily: { time: [time[0]!] } }) as unknown as Forecast;
    const c: WatchConfig = { ...cfg(), rules: [{ id: "r", placeId: "a", metric: "temp", op: "above", value: 20, hours: 12, enabled: true }] };
    const told = async () => (await checkRules(c, io)).sent.length;
    const show = io.notify;
    for (const refuse of [() => false, async () => false, () => Promise.reject(new Error("no permission"))]) {
      io.notify = refuse;
      expect(await told()).toBe(0);
    }
    io.notify = show;
    expect(await told()).toBe(1);
    expect(await told()).toBe(0);
  });

  it("doesn't take the Weather Service's chance for a block of hours for an hour's", async () => {
    const time = Array.from({ length: 24 }, (_, i) => Math.floor(NOW / 3_600_000) * 3600 + i * 3600);
    const f = { utcOffsetSeconds: -18_000, hourly: { time, temp: time.map(() => 30), precipProb: time.map(() => 70) }, daily: { time: [time[0]!] } } as unknown as Forecast;
    const place = { id: "home", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const rule = (metric: "precipProb" | "temp", value: number) => ({ id: metric, placeId: "home", metric, op: "above" as const, value, hours: 12, enabled: true });
    const c = { ...cfg(), places: [place], rules: [rule("precipProb", 60), rule("temp", 20)] };
    const fired = async (source?: string) => {
      const { io } = fakeIO({});
      io.fetchForecast = async () => ({ ...f, source }) as Forecast;
      return (await checkRules(c, io)).sent.length;
    };
    expect(await fired()).toBe(2);
    expect(await fired("nws")).toBe(1);
  });

  it("calls nobody out to fly or fish under a warning, and says so once it's over", async () => {
    const time = Array.from({ length: 48 }, (_, i) => Math.floor(NOW / 3_600_000) * 3600 + (i - 24) * 3600);
    const all = (v: number) => time.map(() => v);
    const f = { utcOffsetSeconds: -18_000, timezone: "America/Chicago", hourly: { time, temp: all(20), dewPoint: all(5), wind10: all(2), dir10: all(180), wind80: all(3), dir80: all(180), wind120: all(3), dir120: all(180), wind180: all(3), dir180: all(180), gust10: all(3), precip: all(0), precipProb: all(0), visibility: all(20_000), cloud: all(0), cloudLow: all(0), cloudMid: all(0), cloudHigh: all(0), pressureMsl: all(1015), code: all(0) }, daily: { time: [time[0]!] } } as unknown as Forecast;
    const rule = (metric: "flyability" | "bite" | "uavWind" | "temp", op: "above" | "below", value: number) => ({ id: metric, placeId: "a", metric, op, value, hours: 3, enabled: true });
    const c = { ...cfg(), drone: { altitudeM: 120, profileId: "" }, rules: [rule("flyability", "above", 60), rule("bite", "above", 1), rule("uavWind", "below", 6), rule("temp", "above", 10)] } as WatchConfig;
    const { io } = fakeIO({});
    io.fetchForecast = async () => f;
    const told = async (answer: () => Promise<WeatherAlert[]>) => {
      io.fetchAlerts = vi.fn(answer);
      return (await checkRules(c, io)).sent.length;
    };
    // The temperature calls nobody out.
    expect(await told(async () => [alert("t", "Tornado Warning")])).toBe(1);
    // Nobody can say whether there's a warning.
    expect(await told(async () => Promise.reject(new Error("HTTP 503 for x")))).toBe(0);
    expect(await told(async () => [alert("w", "Tornado Watch"), alert("over", "Tornado Warning", { expires: "2026-05-20T20:59:00Z" })])).toBe(3);
    // Once a day, and no question for what was told already.
    expect(await told(async () => [])).toBe(0);
    expect(io.fetchAlerts).not.toHaveBeenCalled();
  });

  it("doesn't name an hour that lies in a warning already out for it, nor speak on a list that may lack some", async () => {
    const time = Array.from({ length: 24 }, (_, i) => NOW / 1000 + i * 3600);
    const wind = (i: number) => (i < 4 ? 20 : 2);
    const f = { utcOffsetSeconds: 0, hourly: { time, code: time.map(() => 0), ...Object.fromEntries(["wind10", "wind80", "wind120", "wind180"].map((k) => [k, time.map((_, i) => wind(i))])), ...Object.fromEntries(["dir10", "dir80", "dir120", "dir180"].map((k) => [k, time.map(() => 180)])) }, daily: { time: [time[0]!] } } as unknown as Forecast;
    const c = { ...cfg(), drone: { altitudeM: 120, profileId: "" }, rules: [{ id: "r", placeId: "a", metric: "uavWind", op: "below", value: 6, hours: 12, enabled: true }] } as WatchConfig;
    const told = async (list: WarnedList) => (await checkRules(c, { ...fakeIO({}).io, fetchForecast: async () => f, fetchWarned: async () => list })).sent.length;
    const hurricane = (from: number, to: number) => alert("h", "Hurricane Warning", { onset: new Date(NOW + from * 3_600_000).toISOString(), ends: new Date(NOW + to * 3_600_000).toISOString(), expires: new Date(NOW + 3_600_000).toISOString() });
    // The first good hour is the one in four hours.
    expect(await told({ alerts: [hurricane(2, 13)] })).toBe(0);
    // It speaks of the first one after it.
    expect(await told({ alerts: [hurricane(2, 9)] })).toBe(1);
    expect(await told({ alerts: [hurricane(2, 4)] })).toBe(1);
    expect(await told({ alerts: [hurricane(6, 9)] })).toBe(1);
    expect(await told({ alerts: [], partial: true })).toBe(0);
    // Hours old, as our server gives it out while the weather service doesn't answer; some minutes are no matter.
    expect(await told({ alerts: [], old: 10_800 })).toBe(0);
    expect(await told({ alerts: [], old: 120 })).toBe(1);
    expect(await told({ alerts: [], unread: 1 })).toBe(0);
  });

  it("asks nobody to wait where the weather service doesn't warn", async () => {
    const time = Array.from({ length: 24 }, (_, i) => Math.floor(NOW / 3_600_000) * 3600 + i * 3600);
    const wind = Object.fromEntries(["wind10", "wind80", "wind120", "wind180", "dir10", "dir80", "dir120", "dir180"].map((k) => [k, time.map(() => 2)]));
    const { io } = fakeIO({});
    io.fetchForecast = async () => ({ utcOffsetSeconds: 0, hourly: { time, code: time.map(() => 0), ...wind }, daily: { time: [time[0]!] } }) as unknown as Forecast;
    io.fetchAlerts = async () => Promise.reject(new Error("HTTP 400 for x"));
    const c = { ...cfg(), drone: { altitudeM: 120, profileId: "" }, rules: [{ id: "r", placeId: "a", metric: "uavWind", op: "below", value: 6, hours: 3, enabled: true }] } as WatchConfig;
    expect((await checkRules(c, io)).sent).toHaveLength(1);
  });

  describe("a rule that reads like a go-ahead", () => {
    const H = 3_600_000;
    const HOUR0 = Math.floor(NOW / H) * H;
    const time = Array.from({ length: 48 }, (_, i) => HOUR0 / 1000 + i * 3600);
    const all = (v: number) => time.map(() => v);
    const calm = { utcOffsetSeconds: -18_000, timezone: "America/Chicago", hourly: { time, temp: all(20), dewPoint: all(5), precip: all(0), precipProb: all(0), code: all(0), cloud: all(0), cloudLow: all(0), cloudMid: all(0), cloudHigh: all(0), visibility: all(30_000), wind10: all(1), wind80: all(2), wind120: all(2), wind180: all(2), dir10: all(180), dir80: all(180), dir120: all(180), dir180: all(180), gust10: all(2), pressureMsl: all(1015) }, daily: { time: [HOUR0 / 1000] } } as unknown as Forecast;
    const place = { id: "home", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const rules = [["flyability", "above", 20], ["bite", "above", 5], ["uavWind", "below", 6]] as const;
    const run = async (fetchAlerts: EngineIO["fetchAlerts"], [metric, op, value]: readonly [string, string, number], at = place) => {
      const { io } = fakeIO({});
      Object.assign(io, { fetchForecast: async () => calm, fetchAlerts });
      const c = { ...cfg(), places: [at], drone: { altitudeM: 100, profileId: "" }, rules: [{ id: "r", placeId: "home", metric, op, value, hours: 12, enabled: true }] } as unknown as WatchConfig;
      const first = (await checkRules(c, io)).sent.map((n) => n.body);
      // What wasn't sent is asked for again at the next check.
      Object.assign(io, { fetchAlerts: async () => [] });
      return [first, (await checkRules(c, io)).sent.length] as const;
    };
    const iso = (h: number) => new Date(HOUR0 + h * H).toISOString();
    const tornado = (o = {}) => alert("tor", "Tornado Warning", { onset: iso(-1), ends: iso(1), expires: iso(1), ...o });

    it("isn't sent while nobody can say whether a warning is on, and comes once somebody can", async () => {
      for (const rule of rules) {
        expect(await run(async () => Promise.reject(new Error("HTTP 503 for the list")), rule), rule[0]).toEqual([[], 1]);
        expect((await run(async () => [], rule))[0], rule[0]).toHaveLength(1);
      }
      // Nobody warns there at all, as on the page; Canada does, by another list.
      const refused = async () => Promise.reject(new Error("HTTP 400 for the list"));
      expect((await run(refused, rules[0], { ...place, lat: 19.43, lon: -99.13 }))[0]).toHaveLength(1);
      expect((await run(refused, rules[0], { ...place, lat: 43.65, lon: -79.38 }))[0]).toEqual([]);
    });
    it("says abroad that official warnings weren't checked, and leaves out hours of one the page has anyway", async () => {
      const sent = async (at: object, list: EngineIO["fetchAlerts"], held?: WeatherAlert[], lang = "en") => {
        const { io } = fakeIO({});
        Object.assign(io, { fetchForecast: async () => calm, fetchAlerts: list, abroad: held && (() => held) });
        const c = { ...cfg(), lang, places: [{ ...place, ...at }], drone: { altitudeM: 100, profileId: "" }, rules: [{ id: "r", placeId: "home", metric: "uavWind", op: "below", value: 6, hours: 12, enabled: true }] } as unknown as WatchConfig;
        return (await checkRules(c, io)).sent.map((n) => n.body);
      };
      const refused = async () => Promise.reject(new Error("HTTP 400 for the list"));
      const mexico = { lat: 19.43, lon: -99.13 };
      const unchecked = /\. Official warnings there weren't checked\.$/;
      expect((await sent(mexico, refused))[0]).toMatch(unchecked);
      expect((await sent(mexico, refused, undefined, "es"))[0]).toMatch(/\. Los avisos oficiales de allí no se comprobaron\.$/);
      expect((await sent({}, async () => []))[0]).not.toMatch(unchecked);
      const red = (from: number, to: number | null) => standIns({ warnings: [{ id: "x", source: "mx", danger: "wind", severity: "Extreme", level: null, names: {}, begins: iso(from), ends: to === null ? null : iso(to), sent: iso(-1) }] } as never, NOW);
      expect(await sent(mexico, refused, red(-1, 14))).toEqual([]);
      expect(await sent(mexico, refused, red(-1, null))).toEqual([]);
      // While it holds nobody is called out, not even for later, as in the US.
      expect(await sent(mexico, refused, red(-1, 3))).toEqual([]);
      expect((await sent(mexico, refused, red(20, 30)))[0]).toMatch(/ now\./);
      // In the US it's the weather service's list that counts, whatever a page holds.
      expect(await sent({}, async () => [], red(-1, 14))).toHaveLength(1);
    });
    it("leaves out the hours of a warning or a storm watch", async () => {
      const [now] = (await run(async () => [], rules[2]))[0];
      expect(now).toMatch(/ now\.$/);
      // While one to act on is on nobody is called out, not even for later.
      expect((await run(async () => [tornado()], rules[2]))[0]).toEqual([]);
      expect((await run(async () => [alert("w", "Tornado Watch", { onset: iso(-1), ends: iso(3), expires: iso(3) })], rules[2]))[0][0]).not.toMatch(/ now\.$/);
      expect((await run(async () => [alert("w", "Tornado Watch", { onset: iso(-1), ends: iso(14), expires: iso(14) })], rules[2]))[0]).toEqual([]);
      // A river's flood that goes on for weeks says nothing of an hour; one that's over doesn't either.
      expect((await run(async () => [alert("f", "Flood Warning", { onset: iso(-90), ends: iso(200), expires: iso(20) }), tornado({ onset: iso(-3), ends: iso(-2), expires: iso(-2) })], rules[2]))[0]).toEqual([now]);
    });
    it("isn't sent while a warning to act on is right beside the place, by a list that's here anyway", async () => {
      const box = (west: number) => ({ type: "Polygon", coordinates: [[[west, 35], [west + 0.5, 35], [west + 0.5, 35.5], [west, 35.5], [west, 35]]] }) as WeatherAlert["geometry"];
      const sent = async (...country: WeatherAlert[]) => {
        const { io } = fakeIO({});
        Object.assign(io, { fetchForecast: async () => calm, fetchAlerts: async () => [], country: () => country });
        const c = { ...cfg(), places: [place], drone: { altitudeM: 100, profileId: "" }, rules: [{ id: "r", placeId: "home", metric: "flyability", op: "above", value: 20, hours: 12, enabled: true }] } as unknown as WatchConfig;
        return (await checkRules(c, io)).sent.length;
      };
      expect(await sent(tornado({ geometry: box(-97.435) }))).toBe(0);
      expect(await sent(tornado({ geometry: box(-97) }))).toBe(1);
      expect(await sent(tornado({ geometry: box(-97.435), onset: iso(-3), ends: iso(-2), expires: iso(-2) }))).toBe(1);
      expect(await sent(alert("f", "Flood Warning", { geometry: box(-97.435), onset: iso(-90), ends: iso(200), expires: iso(20) }))).toBe(1);
    });
    it("doesn't call out to fish under what is out for the water beside a harbor town, which its own list lacks", async () => {
      const at = { onset: iso(-1), ends: iso(14), expires: iso(14) };
      const sent = async (sea: () => Promise<WeatherAlert[]>, [metric, op, value]: readonly [string, string, number] = rules[1], own: WeatherAlert[] = [], where = { ...place, name: "Monterey, CA", lat: 36.6, lon: -121.894 }, canada?: boolean | null, timezone = calm.timezone, partial?: true, near: EngineIO["nearSea"] = seaNear) => {
        const { io } = fakeIO({});
        let asked = 0;
        Object.assign(io, { fetchForecast: async () => ({ ...calm, timezone }), fetchAlerts: async () => own, fetchAtSea: async () => (asked++, { alerts: await sea(), canada, partial }), nearSea: near });
        const c = { ...cfg(), places: [where], drone: { altitudeM: 100, profileId: "" }, rules: [{ id: "r", placeId: "home", metric, op, value, hours: 12, enabled: true }] } as unknown as WatchConfig;
        const first = (await checkRules(c, io)).sent.length;
        await checkRules(c, io);
        return [first, asked];
      };
      // Nothing out: told, and not asked again that day. Inland nobody is asked, nor waited for.
      expect(await sent(async () => Promise.reject(new Error("503")), rules[1], [], place)).toEqual([1, 0]);
      expect(await sent(async () => [])).toEqual([1, 1]);
      // The map of the coasts didn't load: asked, wherever the place is, and nothing told that nobody could rule out.
      const lost = async () => Promise.reject(new Error("no file"));
      expect(await sent(async () => [alert("s", "Gale Warning", at)], rules[1], [], undefined, undefined, undefined, undefined, lost)).toEqual([0, 2]);
      expect(await sent(async () => [], rules[1], [], place, undefined, undefined, undefined, lost)).toEqual([1, 1]);
      for (const event of ["Small Craft Advisory", "Gale Warning", "Gale Watch"]) expect(await sent(async () => [alert("s", event, at)]), event).toEqual([0, 2]);
      // Nobody can say: the next check asks again.
      expect(await sent(async () => Promise.reject(new Error("503")))).toEqual([0, 2]);
      // Off a Canadian town the weather service's "nothing" doesn't count while Environment Canada's list isn't here.
      const halifax = { ...place, name: "Halifax", lat: 44.65, lon: -63.57 };
      for (const [canada, told] of [[true, [1, 1]], [false, [0, 2]], [null, [0, 2]]] as const) expect(await sent(async () => [], rules[1], [], halifax, canada, "America/Halifax"), `${canada}`).toEqual(told);
      expect(await sent(async () => [], rules[1], [], undefined, false)).toEqual([1, 1]);
      // Nor while one may be missing in the list.
      expect(await sent(async () => [], rules[1], [], undefined, undefined, calm.timezone, true)).toEqual([0, 2]);
      // It speaks of the first good hour after it.
      expect((await sent(async () => [alert("s", "Small Craft Advisory", { ...at, ends: iso(3), expires: iso(3) })]))[0]).toBe(1);
      // For flying a gale off the beach counts, as on its page, and nothing that is about the water alone.
      for (const rule of [rules[0], rules[2]]) {
        expect(await sent(async () => [alert("s", "Gale Warning", at)], rule), rule[0]).toEqual([0, 2]);
        for (const event of ["Small Craft Advisory", "Hazardous Seas Warning"]) expect(await sent(async () => [alert("s", event, at)], rule), `${rule[0]} ${event}`).toEqual([1, 1]);
      }
      // What its own list rules out needs no asking.
      expect(await sent(async () => [], rules[1], [alert("w", "High Wind Warning", at)])).toEqual([0, 0]);
    });
    it("leaves out the hours with thunder in the forecast", async () => {
      const { io } = fakeIO({});
      const stormy = { ...calm, hourly: { ...calm.hourly, code: time.map((_, i) => (i < 6 ? 95 : 0)) } };
      Object.assign(io, { fetchForecast: async () => stormy, fetchAlerts: async () => [] });
      const c = { ...cfg(), places: [place], drone: { altitudeM: 100, profileId: "" }, rules: [{ id: "r", placeId: "home", metric: "flyability", op: "above", value: 20, hours: 12, enabled: true }] } as unknown as WatchConfig;
      const [n] = (await checkRules(c, io)).sent;
      expect(n!.body).toMatch(/ at /);
      expect(n!.body).not.toMatch(/ now\.$/);
    });
    it("leaves out the hours of an advisory about being out there, each rule its own", async () => {
      const small = async () => [alert("s", "Small Craft Advisory", { onset: iso(-1), ends: iso(14), expires: iso(14) })];
      expect((await run(small, rules[1]))[0]).toEqual([]);
      expect((await run(small, rules[2]))[0]).toHaveLength(1);
      for (const event of ["Gale Watch", "Hurricane Watch", "Beach Hazards Statement", "Tsunami Advisory"]) {
        const at = { onset: iso(-1), ends: iso(14), expires: iso(14) };
        expect((await run(async () => [alert("s", event, at)], rules[1]))[0], event).toEqual([]);
        // A watch for wind is about flying as well.
        expect((await run(async () => [alert("s", event, at)], rules[2]))[0], event).toHaveLength(/^(Gale|Hurricane)/.test(event) ? 0 : 1);
      }
      expect((await run(async () => [alert("s", "Blowing Dust Advisory", { onset: iso(-1), ends: iso(14), expires: iso(14) })], rules[0]))[0]).toEqual([]);
      const wind = async () => [alert("s", "Wind Advisory", { onset: iso(-1), ends: iso(14), expires: iso(14) })];
      for (const rule of rules) expect((await run(wind, rule))[0], rule[0]).toEqual([]);
    });
    it("leaves the others alone: a warning of strong wind comes whatever is out", async () => {
      expect((await run(async () => Promise.reject(new Error("HTTP 503")), ["uavWind", "above", 1]))[0]).toHaveLength(1);
      expect((await run(async () => [tornado()], ["gust", "above", 1]))[0]).toHaveLength(1);
    });
  });
});

describe("widget snapshot", () => {
  it("keeps when its warnings were last known in full, and the last warning, when a new look can't say", () => {
    const at = "2026-06-24T15:00:00Z";
    const base = { place: { name: "Home", lat: 35, lon: -97 }, unit: "F", now: null, updated: at } as const;
    const until = new Date(NOW + 3_600_000).toISOString();
    const before = { ...base, alert: { event: "Wind Advisory", until }, warnings: { at } };
    const got = { forecast: true, alerts: false };
    const next = (warnings?: WidgetSnapshot["warnings"]) => ({ ...base, alert: null, warnings });
    expect(keepLastGood(next({ at: null, unsure: true }), before, got, NOW)).toMatchObject({ alert: { event: "Wind Advisory" }, warnings: { at, unsure: true } });
    // No answer yet: as it was, and older by the minute.
    expect(keepLastGood(next(), before, got, NOW).warnings).toEqual({ at });
    expect(keepLastGood(next({ at: until }), before, { forecast: true, alerts: true }, NOW)).toMatchObject({ alert: null, warnings: { at: until } });
    // Nobody warns there, and a day without a network doesn't change that.
    expect(keepLastGood(next({ at: null, unsure: true }), { ...before, alert: null, warnings: null }, got, NOW).warnings).toBeNull();
    // Another place, or a widget from before: never known.
    for (const prev of [{ ...before, place: { ...base.place, lat: 40 } }, { ...base, alert: null }]) expect(keepLastGood(next({ at: null, unsure: true }), prev, got, NOW).warnings).toEqual({ at: null, unsure: true });
  });
  it("keeps a warning in effect on a phone whose clock is fast, and drops it in time", () => {
    const place = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const H = 3_600_000;
    const s = forPhoneClock(widgetSnapshot(place, "F", null, [alert("tor", "Tornado Warning")], NOW), NOW, NOW + 2 * H);
    expect(s).toMatchObject({ alert: { event: "Tornado Warning", fast: 2 * H }, updated: new Date(NOW + 2 * H).toISOString() });
    const until = Date.parse(s.alert!.until!);
    // The next refresh couldn't ask for the warnings.
    const none = widgetSnapshot(place, "F", null, null, NOW);
    expect(keepLastGood(none, s, { forecast: true, alerts: false }, until - 60_000 + 2 * H).alert).toEqual(s.alert);
    expect(keepLastGood(none, s, { forecast: true, alerts: false }, until + 2 * H).alert).toBeNull();
    // Right, or behind: nothing to say.
    for (const off of [0, -2 * H]) expect(forPhoneClock({ ...s, alert: { event: "x", until: s.alert!.until } }, NOW, NOW + off).alert).not.toHaveProperty("fast");
  });

  it("leaves what Android put there while it asked, unless its own list has a graver one", () => {
    const at = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const [tor, svr] = [alert("tor", "Tornado Warning", { rank: 120 }), alert("svr", "Severe Thunderstorm Warning", { rank: 85 })];
    const saying = (...list: WeatherAlert[]) => widgetSnapshot(at, "F", null, list, NOW);
    const put = (a: WeatherAlert, ms: number) => ({ ...saying(a), alert: { ...saying(a).alert!, at: ms } });
    const says = (next: WidgetSnapshot, prev: WidgetSnapshot, listAt: number) => keepLastGood(next, prev, { forecast: true, alerts: true, listAt }, NOW).alert?.event;
    const [before, after] = [NOW - 60_000, NOW - 1_000];
    expect(says(saying(), put(svr, after), before)).toBe("Severe Thunderstorm Warning");
    expect(says(saying(svr), put(tor, after), before)).toBe("Tornado Warning");
    expect(says(saying(tor), put(svr, after), before)).toBe("Tornado Warning");
    // The list is newer, or a clock that was wrong said when: what the list says.
    expect(says(saying(), put(tor, before), after)).toBeUndefined();
    expect(says(saying(svr), put(tor, NOW + 3_600_000), before)).toBe("Severe Thunderstorm Warning");
    // One that may lack some takes none away, whoever put it there, and shows a graver one, or the same one lowered.
    const some = (next: WidgetSnapshot, prev: WidgetSnapshot) => keepLastGood(next, prev, { forecast: true, alerts: false, listAt: after }, NOW).alert;
    expect(some(saying(svr), put(tor, before))?.event).toBe("Tornado Warning");
    expect(some(saying(svr), saying(tor))?.event).toBe("Tornado Warning");
    expect(some(saying(tor), saying(svr))?.event).toBe("Tornado Warning");
    expect(some(saying(tor), saying({ ...tor, rank: 130 }))?.rank).toBe(120);
    // An order stands above a watch, whichever of them was there. Older apps note the rank alone, and are compared by it.
    const [order, watch] = [alert("leave", "Evacuation Immediate", { rank: 52 }), alert("watch", "Tornado Watch", { rank: 85 })];
    expect(saying(watch, order).alert?.event).toBe("Evacuation Immediate");
    expect(says(saying(watch), put(order, after), before)).toBe("Evacuation Immediate");
    const older = (a: WeatherAlert) => ({ ...put(a, after), alert: { ...put(a, after).alert!, urgency: undefined } });
    expect(says(saying(svr), older(tor), before)).toBe("Tornado Warning");
    expect(says(saying(tor), older(svr), before)).toBe("Tornado Warning");
    expect(says(saying(), older(svr), before)).toBe("Severe Thunderstorm Warning");
    // What the page or the runner wrote itself has no time.
    expect(says(saying(), saying(tor), before)).toBeUndefined();
    // Over by now.
    expect(says(saying(), put({ ...tor, ends: null, expires: new Date(NOW + 1).toISOString() }, after), before)).toBe("Tornado Warning");
    expect(keepLastGood(saying(), put({ ...tor, ends: null, expires: new Date(NOW + 1).toISOString() }, after), { forecast: true, alerts: true, listAt: before }, NOW + 1).alert).toBeNull();
    // The page has only the time it asked.
    expect(keepLastGood({ ...saying(), warnings: { at: new Date(before).toISOString() } }, put(tor, after), { forecast: true, alerts: true }, NOW).alert?.event).toBe("Tornado Warning");
  });

  it("names a tornado that is there before a flash flood emergency, whatever their ranks", () => {
    const tor = alert("tor", "Tornado Warning", { tags: ["OBSERVED"], rank: 90 });
    const flood = alert("ff", "Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"], rank: 99 });
    const top = (a: WeatherAlert) => widgetSnapshot({ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }, "F", null, [flood, a], NOW).alert!.event;
    expect(top(tor)).toBe("Tornado Warning");
    // Only seen by radar: the emergency.
    expect(top({ ...tor, tags: [] })).toBe("Flash Flood Emergency");
  });

  it("names a warning as the page does, in the app's language", () => {
    const named = (lang: "en" | "es", a: WeatherAlert) => widgetSnapshot({ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }, "F", null, [a], NOW, null, lang).alert!.event;
    for (const a of [alert("t", "Tornado Warning"), alert("s", "Severe Thunderstorm Warning"), alert("w", "Winter Storm Watch"), alert("f", "Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] })])
      for (const lang of ["en", "es"] as const) expect(named(lang, a)).toBe(warningName(a, translator(lang)));
    expect(named("es", alert("t", "Tornado Warning"))).toBe("Aviso de tornado");
  });

  it("carries the top unexpired alert without a forecast", () => {
    const s = widgetSnapshot({ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }, "F", null, [alert("svr", "Severe Thunderstorm Warning"), alert("tor", "Tornado Warning")], NOW);
    expect(s.now).toBeNull();
    expect(s.alert?.event).toBe("Tornado Warning");
  });
  it("adds the next days and hours for the forecast widgets", () => {
    const day0 = Date.parse("2026-05-20T05:00:00Z") / 1000; // local midnight at UTC-5
    const h0 = Date.parse("2026-05-20T20:00:00Z") / 1000;
    const hours = Array.from({ length: 10 }, (_, i) => h0 + i * 3600);
    const f = {
      utcOffsetSeconds: -5 * 3600,
      current: { temp: 25, code: 2, isDay: 1, time: NOW / 1000 },
      hourly: { time: hours, temp: hours.map((_, i) => 20 + i), code: hours.map(() => 3) },
      daily: { time: Array.from({ length: 7 }, (_, i) => day0 + i * 86400), code: [1, 2, 3, 61, 95, 0, 0], tMax: [30, 31, 32, 33, 34, 35, 36], tMin: [10, 11, 12, 13, 14, 15, 16] },
    } as unknown as Forecast;
    const s = widgetSnapshot({ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }, "F", f, null, NOW);
    expect(s.days?.map((d) => d.date)).toEqual(["2026-05-20", "2026-05-21", "2026-05-22", "2026-05-23", "2026-05-24", "2026-05-25", "2026-05-26"]);
    expect(s.days?.[0]).toMatchObject({ code: 1, hiC: 30, loC: 10 });
    // The hour we're in, "Now", has the number above it, the next ones the hours'.
    expect(s.hours?.slice(0, 2)).toEqual([{ time: "2026-05-20T21:00:00.000Z", code: 3, tempC: 25 }, { time: "2026-05-20T22:00:00.000Z", code: 3, tempC: 22 }]);
    // Every remaining hour from the current one (up to 24), so a late refresh doesn't run the widget dry.
    expect(s.hours).toHaveLength(9);
  });
  it("keeps the last forecast and warning when a background download fails", () => {
    const place = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const until = new Date(NOW + 3_600_000).toISOString();
    const prev = {
      ...widgetSnapshot(place, "F", null, null, NOW - 900_000),
      now: { tempC: 20, code: 1, text: "Mainly clear", hiC: 25, loC: 12, isDay: true, time: new Date(NOW - 900_000).toISOString() },
      hours: [{ time: new Date(NOW).toISOString(), code: 1, tempC: 20 }],
      days: [{ date: "2026-05-20", code: 1, hiC: 25, loC: 12 }],
      alert: { event: "Tornado Warning", until },
    };
    const failed = widgetSnapshot(place, "F", null, null, NOW);
    const kept = keepLastGood(failed, prev, { forecast: false, alerts: false }, NOW);
    expect(kept.now?.tempC).toBe(20);
    expect(kept.hours).toEqual(prev.hours);
    expect(kept.days).toEqual(prev.days);
    expect(kept.updated).toBe(prev.updated);
    expect(kept.alert?.event).toBe("Tornado Warning");
    // A warning that has expired, or a successful download, is not carried over.
    expect(keepLastGood(failed, { ...prev, alert: { event: "Tornado Warning", until: new Date(NOW - 1).toISOString() } }, { forecast: false, alerts: false }, NOW).alert).toBeNull();
    expect(keepLastGood(failed, prev, { forecast: true, alerts: true }, NOW)).toBe(failed);
    // Another place: nothing of the old one.
    const moved = widgetSnapshot({ ...place, lat: 40, lon: -100 }, "F", null, null, NOW);
    expect(keepLastGood(moved, prev, { forecast: false, alerts: false }, NOW)).toBe(moved);
  });
});

describe("format and metrics", () => {
  it("formats clock times at a UTC offset without Intl", () => {
    expect(clockAt(NOW, -5 * 3600)).toBe("4 PM");
    expect(dayKeyAt(Date.parse("2026-05-21T03:00:00Z"), -5 * 3600)).toBe(dayKeyAt(NOW, -5 * 3600));
    expect(clockAt(NOW, -5 * 3600, "en", true)).toBe("16:00");
    // A watch that ends on another day says which, by that clock's calendar.
    const issued = Date.parse("2026-12-21T23:30:00-08:00");
    const until = (iso: string, lang?: "en" | "es") => untilBy((ms) => ({ off: clockFromIso(iso)(ms, "en").off, name: "" }), Date.parse(iso), issued, lang);
    expect(until("2026-12-21T23:45:00-08:00")).toBe("11:45 PM");
    expect(until("2026-12-23T12:00:00-08:00")).toBe("Wed 12 PM");
    expect(until("2026-12-23T12:00:00-08:00", "es")).toBe("el mié a las 12 p. m.");
    expect(until("2026-12-22T13:00:00-08:00", "es")).toBe("el martes a la 1 p. m.");
    expect(until("2026-12-21T13:00:00-08:00", "es")).toBe("la 1 p. m.");
    expect(until("2027-01-04T12:00:00-08:00")).toBe("Jan 4 12 PM");
  });

  it("names an end at midnight by the day that ends with it", () => {
    const monday = Date.parse("2026-12-21T18:00:00-08:00");
    const end = (iso: string, lang: "en" | "es" = "en", from?: number) => endBy((ms) => ({ off: clockFromIso(iso)(ms, "en").off, name: "" }), Date.parse(iso), monday, lang, false, from);
    expect(end("2026-12-22T00:00:00-08:00")).toBe("midnight tonight");
    expect(end("2026-12-22T00:00:00-08:00", "es")).toBe("la medianoche de hoy");
    expect(end("2026-12-26T00:00:00-08:00")).toBe("midnight Friday");
    expect(end("2026-12-26T00:00:00-08:00", "es")).toBe("la medianoche del viernes");
    expect(end("2026-12-23T00:00:00-08:00", "en", Date.parse("2026-12-22T06:00:00-08:00"))).toBe("midnight");
    expect(end("2027-01-05T00:00:00-08:00")).toBe("midnight Jan 4");
    expect(end("2026-12-22T00:30:00-08:00")).toBe("Tue 12:30 AM");
    });

  it("hashes to a positive 31-bit integer", () => {
    for (const s of ["", "a", "tor@current", "x".repeat(500)]) {
      const h = hashId(s);
      expect(Number.isInteger(h) && h > 0 && h < 2 ** 31).toBe(true);
    }
  });

  it("round-trips display units and describes rules", () => {
    const units = { temp: "F" as const, wind: "mph" as const };
    expect(toDisplay("temp", fromDisplay("temp", 50, units), units)).toBeCloseTo(50);
    expect(toDisplay("wind", fromDisplay("wind", 15, units), units)).toBeCloseTo(15);
    expect(describeRule("bite", "above", 70, units)).toBe("Bite index above 70");
    expect(describeRule("temp", "below", 0, units)).toBe("Temperature below 32°F");
    const es = translator("es");
    expect(describeRule("bite", "above", 70, units, es)).toBe("Índice de picada por encima de 70");
    expect(describeRule("gust", "above", 17.9, { temp: "C", wind: "kmh" }, es)).toBe("Ráfagas de viento por encima de 64.4 km/h");
  });

  it("shows a threshold as it was typed", () => {
    const units = { temp: "C" as const, wind: "mph" as const };
    expect(describeRule("gust", "above", fromDisplay("wind", 17.6, units), units)).toBe("Wind gusts above 17.6 mph");
    expect(describeRule("gust", "above", fromDisplay("wind", 40, units), units)).toBe("Wind gusts above 40 mph");
    expect(describeRule("temp", "below", 5.5, units)).toBe("Temperature below 5.5°C");
    expect(describeRule("precipProb", "above", 70, units)).toBe("Hourly chance of rain above 70%");
  });

  it("carries a typed number over to other units", () => {
    const us = { temp: "F" as const, wind: "mph" as const };
    const metric = { temp: "C" as const, wind: "kmh" as const };
    expect(retype("temp", "5", metric, us)).toBe("41");
    expect(retype("wind", "40", us, metric)).toBe("64.4");
    expect(retype("temp", "", metric, us)).toBe("");
    expect(retype("score", "70", metric, us)).toBe("70");
    expect(retype("wind", "17.65", us, us)).toBe("17.65");
  });

  it("knows thresholds that can never, or always, be met", () => {
    expect(ruleReach("precipProb", "above", 150)).toBe("never");
    expect(ruleReach("precipProb", "above", 100)).toBe("never");
    expect(ruleReach("uv", "above", -3)).toBe("always");
    expect(ruleReach("bite", "below", 0)).toBe("never");
    expect(ruleReach("flyability", "below", 120)).toBe("always");
    expect(ruleReach("precipProb", "above", 0)).toBeNull();
    expect(ruleReach("temp", "below", -40)).toBeNull();
    for (const m of METRICS) expect(ruleReach(m.id, m.defaultOp, m.defaultValue)).toBeNull();
  });

  it("finds the first hour that meets a threshold", () => {
    const series = [
      { t: 1, v: null },
      { t: 2, v: 5 },
      { t: 3, v: 12 },
    ];
    expect(firstHit(series, "above", 10)).toEqual({ t: 3, v: 12 });
    expect(firstHit(series, "below", 6)).toEqual({ t: 2, v: 5 });
    expect(firstHit(series, "below", 1)).toBeNull();
  });
});

describe("a custom alert for the bite index", () => {
  const time = Array.from({ length: 48 }, (_, i) => NOW / 1000 + (i - 24) * 3600);
  const each = (v: number) => time.map(() => v);
  // Freezing air: by that the water would be cold as well.
  const f = { utcOffsetSeconds: -18_000, lat: 35.2, lon: -97.4, hourly: { time, temp: each(-6), wind10: each(4), cloud: each(20), code: each(1), pressureMsl: each(1015) }, daily: { time: [], sunrise: [], sunset: [] } } as unknown as Forecast;
  const place = { id: "p", name: "Norman, OK", lat: 35.2, lon: -97.4 };
  let last = "";
  const scores = async (fetchWater?: EngineIO["fetchWater"]) => {
    const { io } = fakeIO({});
    const bodies: string[] = [];
    const rules = [{ id: "r", placeId: "p", metric: "bite", op: "above", value: 1, hours: 2, enabled: true }];
    await checkRules({ ...cfg(), places: [place], rules, drone: { altitudeM: 100, profileId: "" } } as unknown as WatchConfig, { ...io, fetchForecast: async () => f, fetchWater, notify: (n: AppNotification) => void bodies.push(n.body) } as EngineIO);
    last = bodies[0] ?? "";
    return Number(/index (\d+)/.exec(last)?.[1]);
  };
  it("counts the water a gauge measured, and estimates it without one", async () => {
    const estimated = await scores();
    const asked: string[] = [];
    // 15 °C is active water: 8 points. The estimate, half a degree, is lethargic: 10 less.
    expect(await scores(async (p) => (asked.push(p.name), { tempC: 15, flowChange24h: null }))).toBe(estimated + 18);
    expect(asked).toEqual(["Norman, OK"]);
    expect(await scores(async () => ({ tempC: null, flowChange24h: null }))).toBe(estimated);
    // A river that rises fast is muddy, a steady one counts for it: as on the page.
    expect(await scores(async () => ({ tempC: 15, flowChange24h: 0.5 }))).toBe(estimated + 18 - 10);
    expect(await scores(async () => ({ tempC: 15, flowChange24h: 0 }))).toBe(estimated + 18 + 5);
    // And it says which it was.
    expect([/estimated/.test(last), (await scores(), /The water's temperature is estimated\.$/.test(last))]).toEqual([false, true]);
    expect(await scores(() => Promise.reject(new Error("502")))).toBe(estimated);
  });
});
