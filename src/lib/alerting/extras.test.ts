import { describe, expect, it } from "vitest";
import "../i18n/all";
import type { Forecast } from "../api/open-meteo";
import type { WeatherAlert } from "../api/types";
import { HttpError } from "../api/http";
import type { ActivityItem, PostDto } from "../community";
import { withDayChances } from "../day-chance";
import type { IncomingStorm } from "../storm-eta";
import { briefingText, checkActivity, checkBriefing, checkLightning, checkRainSoon, checkSpotterReports, checkStorms, parseBriefingTime, type ExtrasIO } from "./extras";
import type { AppNotification, WatchConfig } from "./types";

const NOW = Date.UTC(2026, 9, 13, 13, 0); // 8 AM in Chicago (UTC-5)

function cfg(patch: Partial<WatchConfig["settings"]> = {}, extra: Partial<WatchConfig> = {}): WatchConfig {
  return {
    settings: { enabled: true, level: "warnings", watchCurrent: true, ...patch },
    places: [
      { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 },
      { id: "home", name: "Home", lat: 35.4, lon: -97.5 },
    ],
    rules: [],
    units: { temp: "F", wind: "mph" },
    drone: { altitudeM: 120, profileId: "mini" },
    community: { url: "https://example.test", username: "me", muted: ["Troll"] },
    ...extra,
  };
}

function io(over: Partial<ExtrasIO> = {}) {
  const kv = new Map<string, string>();
  const sent: AppNotification[] = [];
  const base: ExtrasIO = {
    now: () => NOW,
    localClock: () => ({ minutes: 8 * 60, day: "2026-10-13" }),
    fetchForecast: async () => forecast(),
    fetchLightningKm: async () => null,
    fetchNearbyReports: async () => [],
    kvGet: (k) => kv.get(k) ?? null,
    kvSet: (k, v) => void kv.set(k, v),
    notify: (n) => void sent.push(n),
    ...over,
  };
  return { io: base, sent, kv };
}

function forecast(): Forecast {
  const day0 = Date.UTC(2026, 9, 13, 5) / 1000; // local midnight
  const hours = Array.from({ length: 24 }, (_, i) => day0 + i * 3600);
  return {
    lat: 35.22,
    lon: -97.44,
    elevation: 350,
    timezone: "America/Chicago",
    utcOffsetSeconds: -5 * 3600,
    fetchedAt: 0,
    current: {} as Forecast["current"],
    hourly: { time: hours, precipProb: hours.map((_, i) => (i === 15 ? 80 : 10)), precip: hours.map(() => 0), snowfall: hours.map(() => 0), code: hours.map(() => null) } as unknown as Forecast["hourly"],
    daily: { time: [day0, day0 + 86_400], tMax: [26, 20], tMin: [15, 10], code: [95, 3], precipProbMax: [80, 0], gustMax: [16, 5], uvMax: [7, 3] } as unknown as Forecast["daily"],
    minutely15: null,
  };
}

const post = (over: Partial<PostDto>): PostDto => ({
  id: "p1",
  body: "Quarter size hail falling now",
  category: "hail",
  severity: 1,
  lat: 35.2,
  lon: -97.4,
  place: "Norman",
  createdAt: NOW - 10 * 60_000,
  image: null,
  conditions: null,
  author: { username: "spotter1", displayName: "Spotter One", avatarHue: 1, avatarUrl: null, reputation: 0, developer: false, trusted: false },
  verifications: 0,
  comments: 0,
  viewerVerified: false,
  isOwn: false,
  hidden: false,
  nws: null,
  distanceKm: 12.9,
  ...over,
});

describe("lightning", () => {
  it("notifies per place with a cooldown, in the person's units", async () => {
    const t = io({ fetchLightningKm: async (lat) => (lat > 35.3 ? 9.7 : null) });
    const c = cfg({ lightning: { enabled: true, radiusKm: 16 } });
    expect(await checkLightning(c, t.io)).toHaveLength(1);
    expect(t.sent[0]).toMatchObject({ title: "Lightning near Home", kind: "lightning" });
    expect(t.sent[0]!.body).toContain("about 6 mi away");
    expect(await checkLightning(c, t.io)).toHaveLength(0); // cooling down
  });

  it("goes by the distance unit, not the temperature's", async () => {
    const c = (temp: "F" | "C", distance: "mi" | "km") => cfg({ lightning: { enabled: true, radiusKm: 16 } }, { units: { temp, wind: "mph", distance, precip: "in" } });
    const near = () => io({ fetchLightningKm: async () => 15 }).io;
    expect((await checkLightning(c("C", "mi"), near()))[0]!.body).toContain("about 9 mi away");
    expect((await checkLightning(c("F", "km"), near()))[0]!.body).toContain("about 15 km away");
  });

  it("tells once about a place that's both selected and saved", async () => {
    const here = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const c = cfg({ lightning: { enabled: true, radiusKm: 16 } }, { places: [here, { ...here, id: "s" }] });
    expect(await checkLightning(c, io({ fetchLightningKm: async () => 5 }).io)).toHaveLength(1);
  });

  it("does nothing when off or when notifications are off", async () => {
    const t = io({ fetchLightningKm: async () => 2 });
    expect(await checkLightning(cfg(), t.io)).toHaveLength(0);
    expect(await checkLightning(cfg({ enabled: false, lightning: { enabled: true, radiusKm: 16 } }), t.io)).toHaveLength(0);
  });
});

describe("spotter reports", () => {
  it("announces new, severe, recent reports from others once", async () => {
    const reports = [
      post({ id: "a" }),
      post({ id: "own", isOwn: true }),
      post({ id: "self", author: { ...post({}).author, username: "ME" } }),
      post({ id: "muted", author: { ...post({}).author, username: "troll" } }),
      post({ id: "old", createdAt: NOW - 3 * 3_600_000 }),
      post({ id: "fog", category: "fog", severity: 1 }),
      post({ id: "big", category: "observation", severity: 3 }),
    ];
    const t = io({ fetchNearbyReports: async () => reports });
    const c = cfg({ spotter: { enabled: true, radiusKm: 40 } }, { places: [{ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }] });
    const sent = await checkSpotterReports(c, t.io);
    expect(sent.map((n) => n.title)).toEqual(["Hail reported 8 mi from Norman, OK", "Dangerous weather reported 8 mi from Norman, OK"]);
    expect(sent[0]!.body).toBe("Spotter One: Quarter size hail falling now");
    expect(await checkSpotterReports(c, t.io)).toHaveLength(0);
  });

  it("says when nothing backs up a tornado yet, and keeps quiet about what doesn't fit the radar", async () => {
    const fits = { level: "fits" as const, reasons: [{ kind: "rotation" as const, km: 5, deg: 270, at: NOW }] };
    const misfit = { level: "misfit" as const, reasons: [{ kind: "no-storm" as const, km: 100 }] };
    const unsure = { level: "unconfirmed" as const, reasons: [{ kind: "not-seen" as const }] };
    const tornado = (id: string, over: Partial<PostDto> = {}) => post({ id, category: "tornado", body: "Funnel to the west", ...over });
    const reports = [
      tornado("new", { createdAt: NOW - 3_000, unconfirmed: true }),
      tornado("unsure", { check: unsure, unconfirmed: true }),
      tornado("seen", { check: unsure, verifications: 1 }),
      tornado("fits", { check: fits }),
      post({ id: "misfit", check: misfit }),
      post({ id: "just posted", createdAt: NOW - 3_000 }),
      post({ id: "hail", check: unsure }),
    ];
    const t = io({ fetchNearbyReports: async () => reports });
    const c = cfg({ spotter: { enabled: true, radiusKm: 40 } }, { places: [{ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 }] });
    expect((await checkSpotterReports(c, t.io)).map((n) => n.body)).toEqual([
      "Not confirmed yet. Spotter One: Funnel to the west",
      "Not confirmed yet. Spotter One: Funnel to the west",
      "Spotter One: Funnel to the west",
      "Spotter One: Funnel to the west",
      "Spotter One: Quarter size hail falling now",
    ]);
    // Somebody confirmed it, and the other one has been looked at: now they count.
    reports[4] = post({ id: "misfit", check: { level: "unconfirmed", reasons: [...misfit.reasons, { kind: "cleared" }] } });
    reports[5] = post({ id: "just posted", createdAt: NOW - 3_000, check: fits });
    expect(await checkSpotterReports(c, t.io)).toHaveLength(2);
  });

  it("needs a spotter network", async () => {
    const t = io({ fetchNearbyReports: async () => [post({})] });
    expect(await checkSpotterReports(cfg({ spotter: { enabled: true, radiusKm: 40 } }, { community: null }), t.io)).toHaveLength(0);
  });
});

describe("morning briefing", () => {
  it("reads times", () => {
    expect(parseBriefingTime("06:30")).toBe(390);
    expect(parseBriefingTime("25:00")).toBe(420);
    expect(parseBriefingTime(undefined)).toBe(420);
  });

  it("summarises today", () => {
    expect(briefingText(forecast(), cfg(), NOW)).toBe("Thunderstorm. High 79°, low 59°. 80% chance of rain, most likely around 2 PM. Gusts to 36 mph. UV 7 (high).");
  });

  it("says none, little or a figure where the page does, and snow for snow", () => {
    const said = (pop: number, code = 1, c = 26, o: Partial<Forecast> = {}) => {
      const f = { ...forecast(), ...o };
      return /low \S+ (.*?\.)(?= Gusts| Ráfagas)/.exec(briefingText({ ...f, daily: { ...f.daily, precipProbMax: [pop, 0], code: [code, 3], tMax: [c, c] } }, cfg(), NOW))?.[1];
    };
    expect([4, 5, 19, 20].map((p) => said(p))).toEqual(["No rain expected.", "Little chance of rain.", "Little chance of rain.", "20% chance of rain."]);
    expect([said(43, 73, -1), said(12, 3, -1), said(2, 3, 1), said(30, 66, 1)]).toEqual(["43% chance of snow, most likely around 2 PM.", "Little chance of snow.", "No rain or snow expected.", "30% chance of freezing rain."]);
    // Thunder in the name: not "none". Elsewhere a figure from 10% on.
    expect([said(2, 95), said(12, 61, 26, { lat: 48.9, lon: 2.4 })]).toEqual(["Little chance of rain.", "12% chance of rain."]);
    const es = forecast();
    es.daily.code = [73, 3];
    expect(briefingText(es, cfg({}, { lang: "es" }), NOW)).toContain("80% de probabilidad de nieve, sobre todo cerca de las 2 p. m.");
  });

  it("names no likeliest hour in the Weather Service's blocks of hours", () => {
    expect(briefingText({ ...forecast(), source: "nws" }, cfg(), NOW)).toContain("80% chance of rain. Gusts");
  });

  it("doesn't speak of rain that fell before it", () => {
    // Heavy rain until 6 AM, then dry: at 8 AM.
    const f = forecast();
    f.fetchedAt = NOW;
    f.hourly.precipProb = f.hourly.time.map((_, i) => (i <= 6 ? 95 : 2));
    f.hourly.code = f.hourly.time.map((_, i) => (i <= 6 ? 65 : 3));
    f.daily.code = [65, 3];
    expect(briefingText(withDayChances(f), cfg(), NOW)).toMatch(/^Overcast\. High 79°, low 59°\. No rain expected\./);
  });

  it("promises no dry day under a red or orange warning, or a storm watch", async () => {
    const dry = forecast();
    dry.daily.code = [0, 3];
    dry.daily.precipProbMax = [5, 0];
    const flood = { id: "a", event: "Flash Flood Warning", tags: [], source: "nws", severity: "Severe", ends: new Date(NOW + 3_600_000).toISOString(), expires: null } as unknown as WeatherAlert;
    const body = async (fetchAlerts: ExtrasIO["fetchAlerts"], f = dry) => (await checkBriefing(cfg({ briefing: { enabled: true, time: "07:00" } }), io({ fetchForecast: async () => f, fetchAlerts }).io))!.body;
    const usual = "Clear. High 79°, low 59°. Little chance of rain. Gusts to 36 mph. UV 7 (high).";
    expect(await body(async () => [flood])).toBe("High 79°, low 59°. Gusts to 36 mph. UV 7 (high).");
    for (const event of ["Tornado Watch", "Severe Thunderstorm Watch"]) expect(await body(async () => [{ ...flood, event }]), event).toBe("High 79°, low 59°. Gusts to 36 mph. UV 7 (high).");
    expect(await body(async () => [])).toBe(usual);
    expect(await body(async () => [{ ...flood, event: "Flood Watch" }])).toBe(usual);
    expect(await body(async () => [{ ...flood, ends: new Date(NOW - 60_000).toISOString() }])).toBe(usual);
    // Nor on a list with one nobody can read, one that lacks some, or an old one that stands in.
    const told = async (list: object) => (await checkBriefing(cfg({ briefing: { enabled: true, time: "07:00" } }), io({ fetchForecast: async () => dry, fetchWarned: async () => ({ alerts: [], ...list }) }).io))!.body;
    for (const list of [{ unread: 1 }, { partial: true }, { old: 10_800 }]) expect(await told(list), JSON.stringify(list)).toBe("High 79°, low 59°. Gusts to 36 mph. UV 7 (high).");
    expect(await told({ old: 120 })).toBe(usual);
    // The list can't be had: the briefing still comes, and promises nothing. Where nobody warns it says what the page says.
    expect(await body(async () => Promise.reject(new Error("offline")))).toBe("High 79°, low 59°. Gusts to 36 mph. UV 7 (high).");
    expect(await body(async () => Promise.reject(new HttpError("down", 503, "")))).toBe("High 79°, low 59°. Gusts to 36 mph. UV 7 (high).");
    expect(await body(async () => Promise.reject(new HttpError("out of bounds", 400, "")))).toBe(usual);
    expect(await body(async () => [flood], forecast())).toContain("80% chance of rain");
  });

  it("sends once a day, from the chosen time until three hours later", async () => {
    const c = cfg({ briefing: { enabled: true, time: "07:00" } });
    const t = io();
    expect((await checkBriefing(c, t.io))?.title).toBe("Today in Norman, OK");
    expect(await checkBriefing(c, t.io)).toBeNull(); // already sent today
    const early = io({ localClock: () => ({ minutes: 6 * 60 + 59, day: "2026-10-13" }) });
    expect(await checkBriefing(c, early.io)).toBeNull();
    const late = io({ localClock: () => ({ minutes: 10 * 60 + 1, day: "2026-10-13" }) });
    expect(await checkBriefing(c, late.io)).toBeNull();
  });

  it("still comes when its time falls between the last check of the day and midnight", async () => {
    const c = cfg({ briefing: { enabled: true, time: "23:58" } });
    let at = { minutes: 23 * 60 + 56, day: "2026-10-13" };
    const t = io({ localClock: () => at });
    expect(await checkBriefing(c, t.io)).toBeNull();
    at = { minutes: 1, day: "2026-10-14" };
    expect(await checkBriefing(c, t.io)).not.toBeNull();
    at = { minutes: 6, day: "2026-10-14" };
    expect(await checkBriefing(c, t.io)).toBeNull();
    // Its next turn is that evening.
    at = { minutes: 23 * 60 + 59, day: "2026-10-14" };
    expect(await checkBriefing(c, t.io)).not.toBeNull();
  });

  it("is never for a selected location that isn't watched, even when a custom alert uses it", async () => {
    const c = cfg({ watchCurrent: false, briefing: { enabled: true, time: "07:00" } });
    expect((await checkBriefing(c, io().io))?.title).toBe("Today in Home");
    expect(await checkBriefing({ ...c, places: c.places.slice(0, 1) }, io().io)).toBeNull();
  });

  it("writes times on the 24-hour clock when that's chosen", () => {
    expect(briefingText(forecast(), cfg({}, { clock: "24" }), NOW)).toContain("most likely around 14:00.");
  });
});

describe("rain starting soon", () => {
  const T = Math.floor(NOW / 1000 / 900) * 900; // slot boundary before NOW
  const times = Array.from({ length: 12 }, (_, i) => T + (i + 1) * 900);
  const wetFrom = (k: number) => times.map((_, i) => (i >= k ? 0.4 : 0));

  it("notifies once per spell within the lead time, in Spanish when asked", async () => {
    const { io: x, sent, kv } = io({ fetchNowcast: async () => ({ times, precip: wetFrom(2), tempC: 12 }) });
    const c = cfg({ rain: { enabled: true, leadMin: 30 } }, { lang: "es" });
    const n = await checkRainSoon(c, x);
    expect(n?.title).toBe("Lluvia en unos 30 min");
    expect(n?.body).toContain("Norman, OK");
    expect(sent).toHaveLength(1);
    // Ten minutes later: already announced.
    kv.delete("rain-checked");
    expect(await checkRainSoon(c, { ...x, now: () => NOW + 10 * 60_000 })).toBeNull();
  });

  it("stays quiet beyond the lead time, when dry, or already raining", async () => {
    const run = async (precip: number[]) => {
      const { io: x } = io({ fetchNowcast: async () => ({ times, precip, tempC: 12 }) });
      return checkRainSoon(cfg({ rain: { enabled: true, leadMin: 15 } }), x);
    };
    expect(await run(wetFrom(6))).toBeNull();
    expect(await run(times.map(() => 0))).toBeNull();
    expect(await run(wetFrom(0))).toBeNull();
  });
});

describe("storms heading your way", () => {
  const storm = (over: Partial<IncomingStorm> = {}): IncomingStorm => ({
    id: "TLX-A3",
    etaMin: 22,
    arrivesAt: NOW + 22 * 60_000,
    level: 2,
    distanceKm: 20,
    headingDeg: 45,
    speedKt: 30,
    maxHailIn: 1.25,
    maxDbz: 62,
    tvs: null,
    meso: null,
    radar: "TLX",
    stormId: "A3",
    lat: 35.1,
    lon: -97.6,
    ...over,
  });

  it("announces the soonest storm per place once, with hail and motion", async () => {
    const { io: x, sent } = io({ fetchIncomingStorms: async () => [storm()] });
    const c = cfg({ storms: { enabled: true } });
    const out = await checkStorms(c, x);
    expect(out).toHaveLength(2); // current location and Home
    expect(out[0]!.title).toBe("Hailstorm heading for Norman, OK");
    expect(out[0]!.body).toMatch(/in about 20 min\)\. Hail up to 1\.25 in possible\. Moving northeast at 35 mph\./);
    expect(await checkStorms(c, x)).toHaveLength(0);
    expect(sent).toHaveLength(2);
  });

  it("says nothing of what is most likely only rain or snow, and tells the storm behind it", async () => {
    let storms = [storm({ id: "q", level: 0, quiet: true })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true } });
    expect(await checkStorms(c, x)).toHaveLength(0);
    storms = [...storms, storm({ id: "b", level: 0, etaMin: 40 })];
    const out = await checkStorms(c, x);
    expect(out.length).toBeGreaterThan(0);
    expect(out[0]!.body).not.toMatch(/first/);
    // Once lightning is seen in it, it's told.
    storms = [storm({ id: "q2", level: 0 })];
    expect((await checkStorms(cfg({ storms: { enabled: true } }), io({ fetchIncomingStorms: async () => storms }).io)).length).toBeGreaterThan(0);
  });

  it("tells about a more dangerous storm behind one already announced, but not an ordinary one", async () => {
    let storms = [storm({ id: "a", level: 2 })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true }, watchCurrent: true });
    const first = await checkStorms(c, x);
    expect(first.length).toBeGreaterThan(0);
    storms = [storm({ id: "a", level: 2 }), storm({ id: "b", level: 2, etaMin: 30 })];
    expect(await checkStorms(c, x)).toHaveLength(0);
    storms = [...storms, storm({ id: "c", level: 3, tvs: "TVS", etaMin: 35 })];
    const next = await checkStorms(c, x);
    expect(next).toHaveLength(first.length);
    expect(next[0]!.title).toMatch(/^Storm with rotation/);
    expect(await checkStorms(c, x)).toHaveLength(0);
  });

  it("names the most dangerous first when several are new, and the soonest beside it, once", async () => {
    const storms = [storm({ id: "a", level: 1, maxHailIn: 0, etaMin: 10 }), storm({ id: "b", level: 3, meso: 8, etaMin: 30 }), storm({ id: "c", level: 4, tvs: "TVS", etaMin: 35 }), storm({ id: "d", level: 4, tvs: "TVS", etaMin: 40 })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true }, watchCurrent: true });
    const [first] = await checkStorms(c, x);
    expect(first!.title).toMatch(/^Storm with rotation/);
    expect(first!.body).toMatch(/^Arriving around [^(]*\(in about 35 min\)\. .*be ready to take shelter\. A strong storm gets here first, around [^(]*\(in about 10 min\)\.$/);
    expect(await checkStorms(c, x)).toHaveLength(0);
    // One that was told already isn't named again.
    const { io: y } = io({ fetchIncomingStorms: async () => told });
    let told = storms.slice(0, 1);
    expect((await checkStorms(c, y))[0]!.body).not.toContain("gets here first");
    told = storms;
    const [next] = await checkStorms(c, y);
    expect(next!.title).toMatch(/^Storm with rotation/);
    expect(next!.body).not.toContain("gets here first");
  });

  it("says what the first one brings, since it isn't told again", async () => {
    const tornado = storm({ id: "c", level: 4, tvs: "TVS", maxHailIn: 0, etaMin: 35 });
    const body = async (first: Partial<Parameters<typeof storm>[0]>) => (await checkStorms(cfg({ storms: { enabled: true }, watchCurrent: true }), io({ fetchIncomingStorms: async () => [storm({ id: "a", etaMin: 10, ...first }), tornado] }).io))[0]!.body;
    expect(await body({ level: 2, maxHailIn: 2.5 })).toMatch(/shelter\. A hailstorm gets here first, around [^(]*\(in about 10 min\)\. Hail up to 2\.5 in possible\.$/);
    expect(await body({ level: 3, meso: 8, maxHailIn: 0 })).toMatch(/ A rotating storm gets here first, around [^(]*\(in about 10 min\)\.$/);
    expect(await body({ level: 1, meso: null, maxHailIn: 0, turns: true })).toMatch(/ A strong storm gets here first, around [^(]*\(in about 10 min\)\. The radar sees it spinning\.$/);
  });

  it("gives a storm with only rain its minutes up to 15, then within the hour", async () => {
    const body = async (...storms: Parameters<typeof storm>[0][]) => (await checkStorms(cfg({ storms: { enabled: true }, watchCurrent: true }), io({ fetchIncomingStorms: async () => storms.map((x) => storm(x)) }).io))[0]!.body;
    const rain = { id: "r", level: 0 as const, maxHailIn: null, meso: null, onlyRain: true as const };
    expect(await body({ ...rain, etaMin: 15 })).toMatch(/^Arriving around .*\(in about 15 min\)\./);
    expect(await body({ ...rain, etaMin: 16 })).toMatch(/^Near you within the hour, maybe soon\. Moving/);
    expect(await body({ ...rain, etaMin: 31 })).toMatch(/^Near you within the hour\. Moving/);
    expect(await body({ ...rain, onlyRain: undefined, etaMin: 40 })).toMatch(/^Arriving around/);
    expect(await body({ ...rain, etaMin: 30 }, { id: "c", level: 4, tvs: "TVS", etaMin: 35 })).toMatch(/^Arriving around .* A strong storm comes first, within the hour, maybe soon\.$/);
  });

  it("knows a told storm by the name another radar gives it", async () => {
    let storms = [storm({ id: "TLX-A0", also: ["INX-K2"], level: 2 })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true }, watchCurrent: true });
    expect((await checkStorms(c, x)).length).toBeGreaterThan(0);
    storms = [storm({ id: "INX-K2", also: ["VNX-Q1"], level: 2 })];
    expect(await checkStorms(c, x)).toHaveLength(0);
    storms = [storm({ id: "INX-K2", also: ["TLX-A0"], level: 4, tvs: "TVS" })];
    expect((await checkStorms(c, x))[0]!.title).toMatch(/^Storm with rotation/);
  });

  it("tells a place that was just saved nothing that was told there already, and one farther off everything", async () => {
    let [storms, now] = [[storm({ id: "a", also: ["b"], level: 2 })], NOW];
    const { io: x } = io({ now: () => now, fetchLightningKm: async () => 5, fetchIncomingStorms: async () => storms });
    const me = (lat: number) => ({ id: "current", name: "My location", lat, lon: -97.44 });
    const saved = (id: string, lat: number) => ({ id, name: id, lat, lon: -97.44 });
    const check = async (...places: WatchConfig["places"]) => {
      const c = cfg({ lightning: { enabled: true, radiusKm: 16 }, storms: { enabled: true } }, { places });
      now += 60_000;
      return [...(await checkLightning(c, x)), ...(await checkStorms(c, x))].map((n) => n.title);
    };
    const all = (name: string) => [`Lightning near ${name}`, `Hailstorm heading for ${name}`];
    expect(await check(me(35.22))).toEqual(all("My location"));
    // 200 m off, by the storm's other name, and with My location on its way.
    storms = [storm({ id: "b", level: 2 })];
    expect(await check(me(35.22), saved("Home", 35.2218))).toEqual([]);
    expect(await check(me(35.227), saved("Home", 35.2218))).toEqual([]);
    // Deleted by mistake and saved again.
    expect(await check(me(35.227), saved("Again", 35.2218))).toEqual([]);
    expect(await check(me(35.227), saved("Again", 35.2218), saved("Work", 35.25))).toEqual(all("Work"));
    // It got worse: that's news for each.
    storms = [storm({ id: "b", level: 4, tvs: "TVS" })];
    expect(await check(saved("Again", 35.2218), saved("Work", 35.25))).toEqual(["Storm with rotation heading for Again", "Storm with rotation heading for Work"]);
    now += 90 * 60_000;
    expect(await check(saved("Third", 35.2218))).toEqual(["Lightning near Third", "Storm with rotation heading for Third"]);
  });

  /** Minutes at which somebody at 60 mph is told of what is around, checked every five minutes. */
  const drive = async (lightning: (mile: number) => boolean, storms: (mile: number) => string[]) => {
    const told: Record<string, number[]> = { lightning: [], storms: [] };
    let mile = 0;
    const { io: x } = io({ now: () => NOW + mile * 60_000, fetchLightningKm: async () => (lightning(mile) ? 5 : null), fetchIncomingStorms: async () => storms(mile).map((id) => storm({ id, level: 2 })) });
    for (; mile <= 60; mile += 5) {
      const c = cfg({ lightning: { enabled: true, radiusKm: 16 }, storms: { enabled: true } }, { places: [{ id: "current", name: "My location", lat: 35 + mile / 69.05, lon: -97.44 }] });
      for (const n of [...(await checkLightning(c, x)), ...(await checkStorms(c, x))]) told[n.title.startsWith("Lightning") ? "lightning" : "storms"]!.push(mile);
    }
    return told;
  };

  it("tells of another storm's lightning before the 45 minutes are over, but not at every check on a drive along one", async () => {
    // From one storm into another: before the 45 minutes are over.
    expect(await drive((m) => m <= 12 || m >= 38, (m) => (m <= 12 ? ["a"] : m >= 38 ? ["b"] : []))).toEqual({ lightning: [0, 40], storms: [0, 40] });
    expect(await drive(() => true, () => ["a"])).toEqual({ lightning: [0, 30, 60], storms: [0] });
    // Two whose lightning is a few miles apart: a check in between saw none.
    expect((await drive((m) => m <= 10 || m >= 20, () => [])).lightning).toEqual([0, 20, 50]);
  });

  it("a place saved where My location was told isn't told again once that is told far away", async () => {
    let now = NOW;
    const { io: x, kv } = io({ now: () => now, fetchLightningKm: async () => 5 });
    const check = async (minute: number, lat: number, ...places: WatchConfig["places"]) => {
      now = NOW + minute * 60_000;
      return (await checkLightning(cfg({ lightning: { enabled: true, radiusKm: 16 } }, { places: [{ id: "current", name: "My location", lat, lon: -97.44 }, ...places] }), x)).map((n) => n.title);
    };
    const home = { id: "home", name: "Home", lat: 35, lon: -97.44 };
    await check(0, 35);
    expect(await check(5, 35, home)).toEqual([]);
    expect(await check(30, 35.5, home)).toEqual(["Lightning near My location"]);
    expect(await check(40, 35.5, home)).toEqual([]);
    // Its own 45 minutes are over, and no older note stays for good.
    expect(await check(46, 35.5, home)).toEqual(["Lightning near Home"]);
    expect(Object.keys(JSON.parse(kv.get("lightning-at")!) as object).sort()).toEqual(["current", "home"]);
  });

  it("knows a check without lightning from one that failed, and doesn't look while the place stays where it was", async () => {
    let [now, asked] = [NOW, 0];
    let around: () => Promise<number | null> = async () => 5;
    const { io: x } = io({ now: () => now, fetchLightningKm: () => (asked++, around()) });
    const at = async (minute: number, mile: number) => {
      now = NOW + minute * 60_000;
      return (await checkLightning(cfg({ lightning: { enabled: true, radiusKm: 16 } }, { places: [{ id: "current", name: "My location", lat: 35 + mile / 69.05, lon: -97.44 }] }), x)).length;
    };
    expect(await at(0, 0)).toBe(1);
    // It pauses for a while: still the same storm.
    expect([await at(10, 0), await at(20, 5), asked]).toEqual([0, 0, 1]);
    around = () => Promise.reject(new Error("offline"));
    await at(22, 15);
    around = async () => 5;
    expect(await at(25, 15)).toBe(0);
    around = async () => null;
    await at(28, 18);
    around = async () => 5;
    expect(await at(30, 20)).toBe(1);
    // Never sooner than about a quarter of an hour, however far.
    expect([await at(35, 200), await at(45, 200)]).toEqual([0, 1]);
  });

  it("isn't kept silent by a clock that was ahead", async () => {
    let now = NOW + 24 * 3_600_000;
    const { io: x } = io({ now: () => now, fetchLightningKm: async () => 5, fetchIncomingStorms: async () => [storm()] });
    const c = cfg({ lightning: { enabled: true, radiusKm: 16 }, storms: { enabled: true } }, { places: [{ id: "home", name: "Home", lat: 35.4, lon: -97.5 }] });
    const told = async () => (await checkLightning(c, x)).length + (await checkStorms(c, x)).length;
    expect(await told()).toBe(2);
    now = NOW;
    expect(await told()).toBe(2);
    // A little behind is only a clock that was set right.
    now = NOW - 4 * 60_000;
    expect(await told()).toBe(0);
  });

  it("tells with the next check what the device refused", async () => {
    let refuses: "no" | "throws" | null = "no";
    const { io: x } = io({
      fetchLightningKm: async () => 5, fetchIncomingStorms: async () => [storm()],
      notify: () => {
        if (refuses === "throws") throw new Error("not now");
        return !refuses;
      },
    });
    const c = cfg({ lightning: { enabled: true, radiusKm: 16 }, storms: { enabled: true } }, { places: [{ id: "home", name: "Home", lat: 35.4, lon: -97.5 }] });
    const told = async () => (await checkLightning(c, x)).length + (await checkStorms(c, x)).length;
    expect(await told()).toBe(0);
    refuses = "throws";
    expect(await told()).toBe(0);
    refuses = null;
    expect(await told()).toBe(2);
    expect(await told()).toBe(0);
  });

  it("doesn't take to work what only a saved place was told", async () => {
    const { io: x } = io({ fetchLightningKm: async () => 5 });
    const check = async (places: WatchConfig["places"]) => (await checkLightning(cfg({ lightning: { enabled: true, radiusKm: 16 } }, { places }), x)).map((n) => n.title);
    const home = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
    expect(await check([home])).toEqual(["Lightning near Home"]);
    expect(await check([{ ...home, id: "current", name: "My location" }])).toEqual([]);
    expect(await check([{ ...home, id: "current", name: "My location", lat: 35.4 }])).toEqual(["Lightning near My location"]);
  });

  it("speaks up again when an announced storm gets a tornado signature, once, whatever else is behind it", async () => {
    let storms = [storm({ id: "a", level: 1 })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true }, watchCurrent: true });
    const first = await checkStorms(c, x);
    storms = [storm({ id: "a", level: 4, tvs: "TVS" }), storm({ id: "b", level: 4, tvs: "TVS", etaMin: 40 })];
    const next = await checkStorms(c, x);
    expect(next).toHaveLength(first.length);
    expect(next[0]!.title).toMatch(/^Storm with rotation/);
    expect(await checkStorms(c, x)).toHaveLength(0);
    // The signature comes and goes from scan to scan.
    storms = [storm({ id: "a", level: 3 })];
    expect(await checkStorms(c, x)).toHaveLength(0);
    storms = [storm({ id: "a", level: 4, tvs: "TVS" })];
    expect(await checkStorms(c, x)).toHaveLength(0);
  });

  it("reads what older versions remembered", async () => {
    let storms = [storm({ id: "a", level: 2 })];
    const { io: x } = io({ fetchIncomingStorms: async () => storms });
    const c = cfg({ storms: { enabled: true }, watchCurrent: true });
    x.kvSet("storms-seen", JSON.stringify({ "current:a": NOW - 60_000, "home:a": NOW - 60_000 }));
    expect(await checkStorms(c, x)).toHaveLength(0);
    storms = [...storms, storm({ id: "b", level: 3, etaMin: 30 })];
    expect(await checkStorms(c, x)).toHaveLength(2);
  });

  it("gives hail in the rain unit and the time on the chosen clock", async () => {
    const { io: x } = io({ fetchIncomingStorms: async () => [storm()] });
    const [n] = await checkStorms(cfg({ storms: { enabled: true } }, { units: { temp: "C", wind: "kmh", distance: "mi", precip: "in" }, clock: "24" }), x);
    expect(n!.body).toMatch(/^Arriving around \d\d:\d\d \(in about 20 min\)\. Hail up to 1\.25 in possible\./);
  });

  it("says of an ordinary one that it turns, without calling it a rotating storm", async () => {
    const { io: x } = io({ fetchIncomingStorms: async () => [storm({ level: 1, maxHailIn: 0, turns: true })] });
    const [n] = await checkStorms(cfg({ storms: { enabled: true }, watchCurrent: true }), x);
    expect(n!.title).toBe("Strong storm heading for Norman, OK");
    expect(n!.body).toMatch(/The radar sees it spinning\.$/);
  });

  it("calls out rotation", async () => {
    const { io: x } = io({ fetchIncomingStorms: async () => [storm({ tvs: "TVS", level: 4 })] });
    const [n] = await checkStorms(cfg({ storms: { enabled: true }, watchCurrent: true }), x);
    expect(n!.title).toBe("Storm with rotation heading for Norman, OK");
    expect(n!.body).toContain("tornado warning");
  });
});

describe("activity on your reports", () => {
  const item = (over: Partial<ActivityItem>): ActivityItem => ({
    id: "c:1",
    kind: "comment",
    at: NOW - 60_000,
    postId: "p1",
    postPreview: "Hail in Moore",
    actor: { username: "sam", displayName: "Sam" },
    text: "Same here, quarter size",
    ...over,
  });

  it("starts from the first run, then announces new confirmations and comments", async () => {
    let since = 0;
    const { io: x, sent } = io({
      fetchActivity: async (s) => {
        since = s;
        return [item({}), item({ id: "v:p1:kim", kind: "confirm", actor: { username: "kim", displayName: "Kim" }, text: null })];
      },
    });
    const c = cfg({ activity: { enabled: true } });
    expect(await checkActivity(c, x)).toHaveLength(0);
    const out = await checkActivity(c, { ...x, now: () => NOW + 60_000 });
    expect(since).toBe(NOW);
    expect(out.map((n) => n.title)).toEqual(["Sam commented on your report", "Kim confirmed your report"]);
    expect(sent).toHaveLength(2);
  });

  it("announces the NWS confirming a report", async () => {
    const { io: x } = io({
      fetchActivity: async () => [item({ id: "n:p1", kind: "nws", actor: { username: "", displayName: "National Weather Service" }, text: null })],
    });
    const c = cfg({ activity: { enabled: true } });
    await checkActivity(c, x);
    const [n] = await checkActivity(c, { ...x, now: () => NOW + 60_000 });
    expect(n?.title).toBe("The NWS confirmed your report");
    expect(n?.body).toBe("“Hail in Moore” It matches an official NWS storm report and counts as 5 confirmations.");
  });
});
