/**
 * The watcher from end to end: a weather service that puts messages out at their own time, a push service that keeps
 * what it is handed, and phones that decide what to show the way the app does. The clock runs from look to look.
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dangerLevel } from "../../alerting/told";
import { normalizeAlert } from "../../alerts";
import { getDb } from "../../db/client";
import { pushRegistrations } from "../../db/schema";
import { JsonFile } from "./files";
import { ALL_KINDS, kindBit } from "./news";
import { dayOf, Registrations } from "./registrations";
import { PushSender } from "./send";
import { smallSquareAt, squareAt, within } from "./squares";
import { phoneKeys, pushService } from "./testing/phone";
import recorded from "./testing/storms.json";
import { weatherService, type Coming } from "./testing/weather";
import { Watcher } from "./watch";
import { weather } from "./weather";

const toMicrosoft = vi.hoisted(() => ({ port: 0 }));
vi.mock("node:https", async (original) => {
  const { request } = await import("node:http");
  return {
    ...(await original<typeof import("node:https")>()),
    request: (url: string, options: object, answer: (res: IncomingMessage) => void) => request(`http://127.0.0.1:${toMicrosoft.port}${url.replace(/^https:\/\/[^/]+/, "")}`, { ...options, agent: undefined }, answer),
  };
});

/** `held`: from that request on, each waits for `go`. */
const database = vi.hoisted(() => ({ dead: false, held: Infinity, go: Promise.resolve() }));
vi.mock("../../db/client", async (original) => {
  const real = await original<typeof import("../../db/client")>();
  return { ...real, getDb: async () => {
    if (database.dead) throw new Error("no database");
    if (--database.held < 0) await database.go;
    return real.getDb();
  } };
});

const MINUTE = 60_000;
const START = Date.parse("2026-12-23T18:00:00Z");
const PAIR = {
  publicKey: Buffer.from("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", "base64url"),
  privateKey: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
  contact: "https://example.com",
};

let clock = START;
let folder: string;
let sky: Awaited<ReturnType<typeof weatherService>>;
let service: Awaited<ReturnType<typeof pushService>>;
let watcher: Watcher;
let phones: Phone[];

beforeEach(async () => {
  clock = START;
  database.dead = false;
  database.held = Infinity;
  folder = mkdtempSync(path.join(tmpdir(), "sc-push-"));
  vi.stubEnv("DATABASE_URL", `file:${path.join(folder, "test.db")}`);
  (globalThis as { __stormcentralDb?: unknown }).__stormcentralDb = undefined;
  vi.spyOn(console, "error").mockImplementation(() => {});
  sky = await weatherService(() => clock);
  service = await pushService();
  phones = [];
  watcher = await start();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all([sky.close(), service.close()]);
  // A file may just be being written, and that has to be able to go on meanwhile.
  await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** A server that starts, with what is in the folder. */
async function start({ sends = true, retryMs = [1, 1, 1], browsers = false } = {}) {
  const started = new Watcher({ sender: sends ? new PushSender(PAIR, () => clock, retryMs) : null, registrations: new Registrations(folder, 1000, 1000), weather: weather(sky.base), folder, now: () => clock, browsers });
  await started.load();
  return started;
}

interface Phone {
  id: string;
  lat: number;
  lon: number;
  zone?: string;
  keys: ReturnType<typeof phoneKeys>;
}
type Wish = Partial<{ kinds: number; level: number; zone: string; endpoint: string; seenDay: number }>;

async function phone(id: string, lat: number, lon: number, { zone, ...wish }: Wish = {}): Promise<Phone> {
  const made = { id, lat, lon, zone, keys: phoneKeys() };
  phones.push(made);
  await watcher.registrations.put({ id, endpoint: `${service.origin}/fcm/send/${id}`, p256dh: made.keys.p256dh, auth: made.keys.auth, squares: [squareAt(lat, lon)], kinds: ALL_KINDS, level: 1, seenDay: dayOf(clock), ...wish });
  return made;
}

type Packed = { k: string; i: string; d: number; r?: string[]; g?: number[][]; z?: string[] };

/** What came to a phone, in the order it came. */
const messagesFor = (p: Phone) => service.all.filter((h) => h.path === `/fcm/send/${p.id}`).map((h) => JSON.parse(p.keys.read(h.body)) as Packed);

/** What it shows of that: what is for its place, and news to it (lib/alerting/told.ts). */
function shown(p: Phone): string[] {
  const told = new Map<string, number>();
  return messagesFor(p).flatMap((m) => {
    const here = m.g ? within(m.g.map((ring) => ring.flatMap((lat, i) => (i % 2 ? [] : [[ring[i + 1]!, lat]]))), p.lat, p.lon) : m.z!.includes(p.zone!);
    const was = Math.max(-1, ...[m.k, ...(m.r ?? [])].map((name) => told.get(name) ?? -1));
    if (!here || m.d <= was) return [];
    told.set(m.k, m.d);
    return [m.i];
  });
}

/** What the database has. */
async function inDatabase() {
  const all = new Registrations(path.join(folder, "other"));
  await all.refresh(START);
  return all;
}

const saved = () => JSON.parse(readFileSync(path.join(folder, "told.json"), "utf8")) as { unsent: string[]; told: Record<string, unknown> };
const notes = () => readFileSync(path.join(folder, "delays.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);

/** Everything there is to send has been handed over, or given up. */
const settled = () => vi.waitFor(() => expect(saved().unsent).toEqual([]), { timeout: 30_000, interval: 1 });

/** Looks until this time, as often as the watcher asks to. */
async function until(time: number, wait = settled) {
  while (clock < time) {
    const pause = await watcher.look();
    await wait();
    clock += Math.max(1000, pause);
  }
}

let number = 0;
const box = (lat: number, lon: number, size = 0.1) => ({ type: "Polygon" as const, coordinates: [[[lon - size, lat - size], [lon + size, lat - size], [lon + size, lat + size], [lon - size, lat + size], [lon - size, lat - size]]] });
const iso = (time: number) => `${new Date(time).toISOString().slice(0, 19)}Z`;

/** A message that comes out `at` ms after the start, for an hour. */
function issue(event: string, at: number, area: Coming["geometry"] | string[], more: Record<string, unknown> & { vtec?: string; out?: number } = {}): Coming {
  const { vtec, out, ...properties } = more;
  const sent = iso(START + at);
  const made = {
    ...(out != null && { out: START + out }),
    geometry: Array.isArray(area) ? null : area,
    properties: {
      id: `urn:oid:${++number}`,
      event,
      sent,
      effective: sent,
      expires: iso(START + at + 60 * MINUTE),
      messageType: "Alert",
      severity: "Severe",
      headline: `${event} number ${number}`,
      parameters: { VTEC: [`/O.${vtec ?? `NEW.KFFC.TO.W.${String(number).padStart(4, "0")}`}.000000T0000Z-261223T2300Z/`] },
      ...(Array.isArray(area) && { affectedZones: area.map((zone) => `https://api.weather.gov/zones/forecast/${zone}`) }),
      ...properties,
    },
  } as Coming;
  sky.messages.push(made);
  return made;
}
const idOf = (m: Coming) => m.properties.id!;

describe("a warning", () => {
  it("that is out when this starts for the first time wakes nobody; each one after that wakes those it is for, once", async () => {
    issue("Tornado Warning", -10 * MINUTE, box(34, -84));
    const [here, there] = [await phone("here", 34, -84), await phone("there", 40, -100)];
    await until(START + MINUTE);
    expect(service.all).toHaveLength(0);
    const next = issue("Tornado Warning", MINUTE + 1000, box(34, -84));
    await until(START + 40 * MINUTE);
    expect(shown(here)).toEqual([idOf(next)]);
    expect(messagesFor(here)).toHaveLength(1);
    expect(messagesFor(there)).toHaveLength(0);
    const { headers } = service.all[0]!;
    // Kept for as long as it lasts, an hour at the most, and not sleeping through it.
    expect(headers).toMatchObject({ urgency: "high", "content-encoding": "aes128gcm" });
    expect(Number(headers.ttl)).toBeGreaterThan(3500);
    expect(Number(headers.ttl)).toBeLessThanOrEqual(3600);
    expect(headers.topic).toBeUndefined();
    expect(headers.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=BP4z9KsN/);
  });

  it("recorded on December 22, 2026 comes once to every place in it, and again when it is worse", async () => {
    const storms = recorded as unknown as Coming[];
    clock = Date.parse("2026-12-22T23:39:00Z");
    sky.messages = storms;
    // One in the middle of each, one near a corner, and one a little outside.
    for (const [i, { geometry }] of storms.entries()) {
      const ring = (geometry as { coordinates: number[][][] }).coordinates[0]!.slice(1);
      const [lon, lat] = [0, 1].map((axis) => ring.reduce((sum, point) => sum + point[axis]!, 0) / ring.length) as [number, number];
      const [x, y] = ring[0] as [number, number];
      for (const [j, share] of [0, 0.95, 1.1].entries()) await phone(`${i}-${j}`, lat + (y - lat) * share, lon + (x - lon) * share);
    }
    await until(Date.parse("2026-12-23T00:40:00Z"));

    // The same worked out from the list alone, message by message.
    let all = 0;
    for (const p of phones) {
      const told = new Map<string, number>();
      const expected: string[] = [];
      for (const m of storms) {
        const [, action, event] = /^\/O\.(\w+)\.([\w.]+)\.\w+-/.exec(m.properties.parameters!.VTEC![0]!)!;
        const level = dangerLevel(normalizeAlert(m));
        if (action === "CAN" || action === "EXP" || !within((m.geometry as { coordinates: number[][][] }).coordinates, p.lat, p.lon) || level <= (told.get(event!) ?? -1)) continue;
        told.set(event!, level);
        expected.push(idOf(m));
      }
      expect(shown(p), `${p.id} at ${p.lat}, ${p.lon}`).toEqual(expected);
      all += expected.length;
    }
    expect(all).toBeGreaterThan(100);
  }, 60_000);

  it("wakes only those who want its kind, and an advisory only those who want all", async () => {
    const wants = (kinds: string, level: number) => ({ kinds: kindBit(kinds), level, zone: "SCZ001" });
    const tornado = await phone("tornado", 34, -84, wants("Tornado Warning", 1));
    const winter = await phone("winter", 34, -84, wants("Winter Storm Warning", 1));
    const all = await phone("all", 34, -84, wants("Winter Storm Warning", 2));
    sky.zones["forecast/SCZ001"] = box(34, -84);
    await until(START + 5000);
    issue("Winter Weather Advisory", 6000, ["SCZ001"], { vtec: "NEW.KFFC.WW.Y.0001" });
    const warning = issue("Winter Storm Warning", 60_000, ["SCZ001"], { vtec: "NEW.KFFC.WS.W.0001" });
    await until(START + 2 * MINUTE);
    expect(messagesFor(tornado)).toEqual([]);
    expect(shown(winter)).toEqual([idOf(warning)]);
    expect(shown(all)).toHaveLength(2);
  });

  it("for zones waits until each can be drawn, and those drawn once aren't asked for again", async () => {
    const [one, two] = [await phone("one", 34, -84, { zone: "SCZ001" }), await phone("two", 36, -84, { zone: "SCZ002" })];
    sky.zones["forecast/SCZ001"] = box(34, -84);
    await until(START + 5000);
    const first = issue("Winter Storm Warning", 6000, ["SCZ001", "SCZ002"], { vtec: "NEW.KFFC.WS.W.0001" });
    await until(START + 40_000, async () => {});
    await vi.waitFor(() => expect(messagesFor(one)).toHaveLength(1));
    expect(shown(one)).toEqual([idOf(first)]);
    expect(shown(two)).toEqual([]);
    // After a restart in between, too.
    watcher = await start();
    sky.zones["forecast/SCZ002"] = { type: "GeometryCollection", geometries: [box(36, -84), { type: "MultiPolygon", coordinates: [box(36, -85).coordinates] }] };
    await until(START + 2 * MINUTE);
    expect(shown(one)).toEqual([idOf(first)]);
    expect(shown(two)).toEqual([idOf(first)]);
    sky.asked = [];
    const second = issue("Ice Storm Warning", 3 * MINUTE, ["SCZ001", "SCZ002"], { vtec: "NEW.KFFC.IS.W.0001" });
    await until(START + 4 * MINUTE);
    expect(shown(two)).toEqual([idOf(first), idOf(second)]);
    expect(sky.asked.filter((url) => url.startsWith("/zones"))).toEqual([]);
  });

  it("that reaches the list late is found in the full one, and counted", async () => {
    const here = await phone("here", 34, -84);
    await until(START + MINUTE);
    const late = issue("Tornado Warning", 2 * MINUTE, box(34, -84), { out: 25 * MINUTE });
    await until(START + 24 * MINUTE);
    expect(watcher.state()).toMatchObject({ state: "on", missed: 0 });
    await until(START + 36 * MINUTE);
    expect(shown(here)).toEqual([idOf(late)]);
    expect(watcher.state().missed).toBe(1);
    expect(notes()).toEqual([expect.objectContaining({ missed: true, kind: "Tornado Warning" })]);
  });
});

it("hands over six at once, to a crowd, the tornado emergency before all others", async () => {
  // All in the way of all six.
  const crowd = await Promise.all(Array.from({ length: 350 }, (_, i) => phone(`p${i}`, 34 + (i % 10) / 200, -84)));
  await until(START + 5000);
  const kinds = ["Flash Flood Warning", "Severe Thunderstorm Warning", "Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"];
  kinds.forEach((kind, i) => issue(kind, 6000, box(34, -84, 0.2 + i / 100), { vtec: `NEW.KFFC.XX.W.${1000 + i}` }));
  const emergency = issue("Tornado Warning", 6000, box(34, -84, 0.3), { parameters: { VTEC: ["/O.NEW.KFFC.TO.W.0099.261223T1800Z-261223T2300Z/"], tornadoDamageThreat: ["CATASTROPHIC"] } });
  await until(START + 20_000);
  expect(service.all).toHaveLength(6 * 350);
  for (const p of crowd) expect(new Set(shown(p)).size).toBe(6);
  const byPath = new Map(crowd.map((p) => [`/fcm/send/${p.id}`, p]));
  const first = service.all.slice(0, 300).map((h) => (JSON.parse(byPath.get(h.path)!.keys.read(h.body)) as Packed).i);
  // Not all of them: four connections aren't equally fast. In any order it would be 50.
  expect(first.filter((id) => id === idOf(emergency)).length).toBeGreaterThan(200);
  expect(service.connections).toBeLessThanOrEqual(4);
  expect(service.mostOpen).toBeLessThanOrEqual(300);
}, 60_000);

describe("a break", () => {
  it("in the middle of handing over: everybody has it once afterwards, though some got it twice", async () => {
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => phone(`p${i}`, 34, -84)));
    // Its tries end with it.
    watcher = await start({ retryMs: [] });
    await until(START + 5000);
    const warning = issue("Tornado Warning", 6000, box(34, -84));
    let taken = 0;
    service.answer = () => (taken++ < 15 ? 201 : null);
    clock += 5000;
    await watcher.look();
    await vi.waitFor(() => expect(taken).toBe(40));
    expect(saved().unsent).toHaveLength(1);
    expect(service.all).toHaveLength(15);

    service.answer = () => 201;
    clock += 20_000;
    watcher = await start();
    await until(START + 2 * MINUTE);
    for (const p of all) expect(shown(p)).toEqual([idOf(warning)]);
    expect(service.all).toHaveLength(15 + 40);
    expect(watcher.state().missed).toBe(0);
  });

  it("in the middle of handing over a warning that was cancelled by the time it's back: that isn't sent on", async () => {
    const [one, two] = [await phone("one", 34, -84), await phone("two", 34, -84)];
    watcher = await start({ retryMs: [] });
    await until(START + 5000);
    const warning = issue("Tornado Warning", 6000, box(34, -84), { vtec: "NEW.KFFC.TO.W.0007" });
    issue("Tornado Warning", MINUTE, box(34, -84), { vtec: "CAN.KFFC.TO.W.0007", messageType: "Cancel" });
    service.answer = (h) => (h.path.endsWith("one") ? 201 : null);
    clock += 5000;
    await watcher.look();
    await vi.waitFor(() => expect(messagesFor(one)).toHaveLength(1));
    service.answer = () => 201;
    clock += 2 * MINUTE;
    watcher = await start();
    await until(clock + MINUTE);
    expect(shown(one)).toEqual([idOf(warning)]);
    expect(shown(two)).toEqual([]);
  });

  it.each([10, 200])("of %i minutes: what came out meanwhile and still counts is told once, and not held against the speed", async (minutes) => {
    const here = await phone("here", 34, -84);
    issue("Tornado Warning", -MINUTE, box(34, -84), { vtec: "NEW.KFFC.TO.W.0001" });
    await until(START + MINUTE);
    const at = (part: number) => MINUTE + part * minutes * MINUTE;
    const rest = { expires: iso(START + at(1) + 60 * MINUTE) };
    issue("Tornado Warning", at(0.1), box(34, -84), { vtec: "CON.KFFC.TO.W.0001", ...rest });
    issue("Tornado Warning", at(0.2), box(34, -84), { vtec: "NEW.KFFC.TO.W.0002", ...rest });
    issue("Tornado Warning", at(0.5), box(34, -84), { vtec: "CAN.KFFC.TO.W.0002", messageType: "Cancel", ...rest });
    issue("Flash Flood Warning", at(0.3), box(34, -84), { vtec: "NEW.KFFC.FF.W.0003", ...rest });
    const extended = issue("Flash Flood Warning", at(0.7), box(34, -84), { vtec: "EXT.KFFC.FF.W.0003", ...rest });
    clock += minutes * MINUTE;
    watcher = await start();
    await until(clock + 21 * MINUTE);
    expect(shown(here)).toEqual([idOf(extended)]);
    expect(service.all).toHaveLength(1);
    expect(watcher.state()).toMatchObject({ state: "on", missed: 0 });
    expect(watcher.state().delay).toBeUndefined();
  });
});

describe("without its database", () => {
  it("wakes the phones it knows, also after a restart", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    await watcher.registrations.tidy();
    database.dead = true;
    watcher = await start();
    const warning = issue("Tornado Warning", MINUTE, box(34, -84));
    await until(START + 15 * MINUTE);
    expect(shown(here)).toEqual([idOf(warning)]);
  });

  it("and without having known any, waits for it", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    await watcher.registrations.tidy();
    rmSync(path.join(folder, "registrations.json"));
    database.dead = true;
    watcher = await start();
    const warning = issue("Tornado Warning", MINUTE, box(34, -84));
    await until(START + 3 * MINUTE, async () => {});
    expect(service.all).toHaveLength(0);
    database.dead = false;
    await until(START + 5 * MINUTE, async () => {});
    await settled();
    expect(shown(here)).toEqual([idOf(warning)]);
  });

  it("says that it can't register or forget a phone, wakes one that left no more, and finishes that later", async () => {
    await phone("leaves", 34, -84);
    await until(START + 5000);
    database.dead = true;
    await expect(phone("comes", 34, -84)).rejects.toThrow();
    await expect(watcher.registrations.remove("leaves")).rejects.toThrow();
    issue("Tornado Warning", MINUTE, box(34, -84));
    await until(START + 2 * MINUTE);
    database.dead = false;
    issue("Tornado Warning", 20 * MINUTE, box(34, -84));
    await until(START + 25 * MINUTE);
    expect(service.all).toHaveLength(0);
    await watcher.registrations.tidy();
    expect((await inDatabase()).size).toBe(0);
  });
});

describe("a push service", () => {
  it("that no longer knows a phone has it forgotten, and the others get theirs", async () => {
    const [gone, unknown, here] = [await phone("gone", 34, -84), await phone("unknown", 34, -84), await phone("here", 34, -84)];
    await until(START + 5000);
    service.answer = (h) => (h.path.endsWith("/gone") ? 410 : h.path.endsWith("/unknown") ? 404 : 201);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 15_000);
    expect(shown(here)).toHaveLength(1);
    await vi.waitFor(() => expect(watcher.registrations.size).toBe(1));
    await watcher.registrations.tidy();
    const left = await inDatabase();
    expect([gone, unknown, here].map((p) => !!left.get(p.id))).toEqual([false, false, true]);
    expect(watcher.state().state).toBe("on");
  });

  it("that is too busy gets it again later, as late as it asks, and each phone has it once", async () => {
    const all = [await phone("one", 34, -84), await phone("two", 34, -84), await phone("three", 34, -84)];
    await until(START + 5000);
    const tries = new Map<string, number>();
    service.answer = (h) => {
      const n = (tries.get(h.path) ?? 0) + 1;
      tries.set(h.path, n);
      return n > 2 ? 201 : n > 1 ? 503 : { status: 429, headers: { "retry-after": "1" } };
    };
    issue("Tornado Warning", 6000, box(34, -84));
    const before = Date.now();
    await until(START + 15_000);
    expect(Date.now() - before).toBeGreaterThanOrEqual(1000);
    for (const p of all) expect(messagesFor(p)).toHaveLength(1);
    expect([...tries.values()]).toEqual([3, 3, 3]);
  });

  it("that takes nothing is given up on, nobody is forgotten, and it shows", async () => {
    await phone("one", 34, -84);
    await phone("two", 34, -84);
    await until(START + 5000);
    let asked = 0;
    service.answer = () => (asked++, 403);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 15_000);
    // Our own mistake: asking again wouldn't help.
    expect(asked).toBe(2);
    expect(watcher.state().state).toBe("failing");
    service.answer = () => 500;
    issue("Tornado Warning", 20_000, box(34, -84));
    await until(START + 30_000);
    expect(watcher.registrations.size).toBe(2);
    service.answer = () => 201;
    for (let i = 1; i < 6; i++) issue("Tornado Warning", i * MINUTE, box(34, -84));
    await until(START + 6 * MINUTE);
    expect(watcher.state().state).toBe("on");
  });

  it("that can't be reached doesn't keep others waiting", async () => {
    await phone("nowhere", 34, -84, { endpoint: "http://127.0.0.1:1/fcm/send/nowhere-in-the-world" });
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 15_000);
    expect(shown(here)).toHaveLength(1);
    expect(watcher.registrations.size).toBe(2);
  });

  it("isn't handed one that has ended", async () => {
    await phone("here", 34, -84);
    await until(START + 5000);
    service.answer = () => ((clock += 2 * 60 * MINUTE), 503);
    issue("Tornado Warning", 6000, box(34, -84));
    clock += 5000;
    await watcher.look();
    await settled();
    expect(service.all).toHaveLength(0);
  });
});

describe("the National Weather Service", () => {
  it("answering with errors or half a list is asked again, ever more slowly, and nothing is lost", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    const warning = issue("Tornado Warning", 6000, box(34, -84));
    const pauses: number[] = [];
    for (const trouble of [500, "half", 502, "half", 404] as const) {
      sky.trouble = () => trouble;
      pauses.push(await watcher.look());
      clock += pauses.at(-1)!;
    }
    expect(pauses).toEqual([7000, 10_000, 20_000, 30_000, 30_000]);
    expect(watcher.state().state).toBe("late");
    expect(service.all).toHaveLength(0);
    sky.trouble = null;
    await until(clock + MINUTE);
    expect(shown(here)).toEqual([idOf(warning)]);
    expect(watcher.state().state).toBe("on");
  });

  it("whose list of messages is broken is asked for the full one, just as often however long it lasts", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    sky.trouble = (url) => (url === "/alerts" ? 500 : null);
    const warning = issue("Tornado Warning", 6000, box(34, -84), { vtec: "NEW.KFFC.TO.W.0007" });
    await until(START + 5 * MINUTE);
    expect(shown(here)).toEqual([idOf(warning)]);
    // Worse, and over in a part of it: two messages at once.
    const worse = issue("Tornado Warning", 5 * MINUTE + 30_000, box(34, -84), { vtec: "CON.KFFC.TO.W.0007", messageType: "Update", description: "THIS IS A PARTICULARLY DANGEROUS SITUATION." });
    issue("Tornado Warning", 5 * MINUTE + 30_000, box(35, -84), { vtec: "CAN.KFFC.TO.W.0007", messageType: "Cancel" });
    await until(START + 5 * MINUTE + 40_000);
    expect(shown(here)).toEqual([idOf(warning), idOf(worse)]);
    expect(watcher.state()).toMatchObject({ state: "on", missed: 0 });
  });

  it("that says we ask too often is left alone for as long as it says", async () => {
    await until(START + 5000);
    sky.trouble = () => 429;
    sky.asked = [];
    expect(await watcher.look()).toBe(7000);
    expect(sky.asked).toHaveLength(1);
  });

  it("with more than a page of messages is read to the end", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    const warning = issue("Tornado Warning", 6000, box(34, -84));
    for (let i = 0; i < 1100; i++) issue("Wind Advisory", 7000 + i, [`SCZ${String(i % 900).padStart(3, "0")}`], { vtec: `NEW.KFFC.WI.Y.${2000 + i}` });
    await until(START + 15_000, async () => {});
    await vi.waitFor(() => expect(messagesFor(here)).toHaveLength(1));
    expect(shown(here)).toEqual([idOf(warning)]);
  });

  it("sending something that makes no sense doesn't stop the rest", async () => {
    const here = await phone("here", 34, -84);
    await until(START + 5000);
    for (const broken of [{ description: 5 }, { parameters: "none" }, { event: null }, { affectedZones: [null] }]) issue("Tornado Warning", 6000, box(34, -84), broken as Record<string, unknown>);
    issue("Tornado Warning", 6000, { type: "Polygon", coordinates: null } as never);
    const warning = issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 30_000);
    expect(shown(here)).toContain(idOf(warning));
  });
});

it("only notes how late they come when it isn't to send", async () => {
  watcher = await start({ sends: false });
  await until(START + 5000);
  issue("Tornado Warning", 60_000, box(34, -84), { vtec: "NEW.KFFC.TO.W.0007", out: 75_000 });
  issue("Tornado Warning", 200_000, box(34, -84), { vtec: "CON.KFFC.TO.W.0007" });
  await until(START + 5 * MINUTE);
  expect(service.all).toHaveLength(0);
  expect(notes()).toEqual([{ event: "2026.KFFC.TO.W.0007", kind: "Tornado Warning", why: "new", level: 0, sent: "2026-12-23T18:01:00Z", seen: "2026-12-23T18:01:15.000Z", seconds: 15 }]);
  expect(watcher.state()).toEqual({ state: "recording", age: 5, missed: 0, delay: { count: 1, half: 15, most: 15 } });
});

describe("what it keeps", () => {
  it("is for the server's user alone, and says nothing about who was sent what", async () => {
    await phone("here", 34.0123, -84.0456);
    await until(START + 5000);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 30_000);
    await watcher.registrations.tidy();
    for (const file of ["told.json", "registrations.json", "delays.jsonl"]) expect(statSync(path.join(folder, file)).mode & 0o077, file).toBe(0);
    for (const file of ["told.json", "delays.jsonl"]) expect(readFileSync(path.join(folder, file), "utf8")).not.toMatch(/here|fcm/);
    expect(readFileSync(path.join(folder, "registrations.json"), "utf8")).not.toMatch(/34\.0|84\.0/);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/here|fcm/);
  });

  it("drops a phone not heard from in sixty days, and an event two days after its end", async () => {
    await phone("old", 34, -84, { seenDay: dayOf(START) - 61 });
    await phone("known", 34, -84, { seenDay: dayOf(START) - 60 });
    await until(START + 5000);
    await vi.waitFor(() => expect(watcher.registrations.size).toBe(1));
    await watcher.registrations.tidy();
    const left = await inDatabase();
    expect([!!left.get("old"), !!left.get("known")]).toEqual([false, true]);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 30_000);
    expect(Object.keys(saved().told)).toHaveLength(1);
    clock += 50 * 60 * MINUTE;
    await until(clock + 2 * MINUTE);
    expect(Object.keys(saved().told)).toHaveLength(0);
  });

  it("has a phone once, also when it comes back with a new token", async () => {
    await phone("before", 34, -84, { endpoint: `${service.origin}/fcm/send/the-same` });
    await phone("after", 34, -84, { endpoint: `${service.origin}/fcm/send/the-same` });
    await watcher.registrations.refresh(clock);
    expect([watcher.registrations.size, !!watcher.registrations.get("after")]).toEqual([1, true]);
  });
});

describe("a warning that is over before everybody has it", () => {
  /** Asked again and again, for as long as the test needs. */
  const patient = { retryMs: Array<number>(500).fill(20) };
  const waiting = async () => {};

  it("isn't handed over at the next try, and that isn't held against the push service", async () => {
    const [now, later] = [await phone("now", 34, -84), await phone("later", 34, -84)];
    watcher = await start(patient);
    await until(START + 5000);
    const warning = issue("Tornado Warning", 6000, box(34, -84), { vtec: "NEW.KFFC.TO.W.0007" });
    issue("Tornado Warning", 12_000, box(34, -84), { vtec: "CAN.KFFC.TO.W.0007", messageType: "Cancel" });
    service.answer = (h) => (h.path.endsWith("/later") ? 503 : 201);
    await until(START + 11_000, waiting);
    await vi.waitFor(() => expect(messagesFor(now)).toHaveLength(1));
    expect(saved().unsent).toHaveLength(1);
    await until(START + 16_000);
    service.answer = () => 201;
    expect([shown(now), shown(later)]).toEqual([[idOf(warning)], []]);
    expect(watcher.state().state).toBe("on");
  });

  it("goes on only where it still is, and where it got worse only that is sent", async () => {
    const [stays, left, worse] = [await phone("stays-later", 34, -84), await phone("left-later", 34.9, -84), await phone("worse-later", 34, -84.02)];
    watcher = await start(patient);
    await until(START + 5000);
    const shape = (north: number) => ({ type: "Polygon", coordinates: [[[-84.1, 33.9], [-83.9, 33.9], [-83.9, north], [-84.1, north], [-84.1, 33.9]]] }) as Coming["geometry"];
    const warning = issue("Tornado Warning", 6000, shape(35), { vtec: "NEW.KFFC.TO.W.0007" });
    issue("Tornado Warning", 12_000, shape(34.2), { vtec: "CON.KFFC.TO.W.0007", messageType: "Update" });
    service.answer = () => 503;
    await until(START + 16_000, waiting);
    service.answer = () => 201;
    await settled();
    expect([shown(stays), messagesFor(left)]).toEqual([[idOf(warning)], []]);

    const flood = issue("Flash Flood Warning", 20_000, box(34, -84), { vtec: "NEW.KFFC.FF.W.0003" });
    const emergency = issue("Flash Flood Warning", 26_000, box(34, -84), { vtec: "CON.KFFC.FF.W.0003", messageType: "Update", parameters: { VTEC: ["/O.CON.KFFC.FF.W.0003.000000T0000Z-261223T2300Z/"], flashFloodDamageThreat: ["CATASTROPHIC"] } });
    service.answer = () => 503;
    await until(START + 31_000, waiting);
    service.answer = () => 201;
    await settled();
    expect(messagesFor(worse).map((m) => m.i)).toEqual([idOf(warning), idOf(emergency)]);
    expect(messagesFor(worse).map((m) => m.i)).not.toContain(idOf(flood));
  });

  it("isn't sent to zones that could only be drawn after it was cancelled there, or replaced", async () => {
    const [one, two] = [await phone("one", 34, -84, { zone: "SCZ001" }), await phone("two", 36, -84, { zone: "SCZ002" })];
    await until(START + 5000);
    const first = issue("Winter Storm Warning", 6000, ["SCZ001", "SCZ002"], { vtec: "NEW.KFFC.WS.W.0001" });
    issue("Winter Storm Warning", 60_000, ["SCZ001"], { vtec: "CAN.KFFC.WS.W.0001", messageType: "Cancel" });
    await until(START + 90_000, waiting);
    sky.zones["forecast/SCZ001"] = box(34, -84);
    // The first zone's own phone is close enough to be woken for the second.
    sky.zones["forecast/SCZ002"] = { type: "GeometryCollection", geometries: [box(36, -84), box(34, -84)] };
    await until(START + 3 * MINUTE, waiting);
    await settled();
    expect(shown(two)).toEqual([idOf(first)]);
    expect(messagesFor(one)).toHaveLength(1);
    expect(shown(one)).toEqual([]);

    const three = await phone("three", 38, -84, { zone: "SCZ003" });
    const second = issue("Winter Storm Watch", 4 * MINUTE, ["SCZ003"], { vtec: "NEW.KFFC.WS.A.0002" });
    issue("Winter Storm Warning", 5 * MINUTE, ["SCZ003"], { vtec: "UPG.KFFC.WS.A.0002", messageType: "Cancel" });
    await until(START + 6 * MINUTE, waiting);
    sky.zones["forecast/SCZ003"] = box(38, -84);
    await until(START + 7 * MINUTE, waiting);
    await settled();
    expect(messagesFor(three).map((m) => m.i)).not.toContain(idOf(second));
  });
});

describe("addresses that never work", () => {
  const some = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => phone(`fake${i}`, 34, -84)));

  it("don't make the others look bad, and are gone after a few warnings, together", async () => {
    const here = await phone("here", 34, -84);
    await some(3);
    await until(START + 5000);
    service.answer = (h) => (h.path.includes("fake") ? 403 : 201);
    for (let i = 1; i < 6; i++) {
      issue("Tornado Warning", i * MINUTE, box(34, -84));
      await until(START + i * MINUTE + 30_000);
      expect(watcher.state().state).toBe("on");
      if (i === 2) expect(watcher.state().phones).toEqual({ now: 4, most: 1000 });
    }
    expect(watcher.state().phones).toEqual({ now: 1, most: 1000 });
    expect(shown(here)).toHaveLength(5);
    expect((await inDatabase()).size).toBe(4);
    await watcher.registrations.tidy();
    expect((await inDatabase()).size).toBe(1);
  });

  it("aren't told from our own keys being refused: then it shows, also after a restart, and nobody goes", async () => {
    const all = await some(3);
    await until(START + 5000);
    issue("Tornado Warning", 6000, box(34, -84));
    await until(START + 30_000);
    for (const p of all) expect(shown(p)).toHaveLength(1);
    await watcher.registrations.tidy();
    watcher = await start();
    service.answer = () => 403;
    for (let i = 1; i < 6; i++) issue("Tornado Warning", i * MINUTE, box(34, -84));
    await until(START + 6 * MINUTE);
    expect(watcher.state()).toMatchObject({ state: "failing", phones: { now: 3 } });
  });

  it("aren't forgotten with the phone they belonged to, once that has a new one", async () => {
    await phone("here", 34, -84);
    await until(START + 5000);
    const old = watcher.registrations.get("here")!;
    await phone("here", 34, -84, { endpoint: `${service.origin}/fcm/send/here-anew` });
    watcher.registrations.forget(old);
    expect(watcher.registrations.get("here")?.endpoint).toMatch(/here-anew$/);
  });
});

describe("the list of phones", () => {
  const registration = (i: number) => ({ id: `p${i}`, endpoint: `${service.origin}/fcm/send/p${i}`, ...keys, squares: ["136:-336"], kinds: ALL_KINDS, level: 1, seenDay: dayOf(START) });
  const { p256dh, auth } = phoneKeys();
  const keys = { p256dh, auth };
  const inFile = () => (JSON.parse(readFileSync(path.join(folder, "registrations.json"), "utf8")) as { id: string }[]).map((r) => r.id);

  it("has room for so many, and takes back those it knows", async () => {
    const list = new Registrations(folder, 2, 1000);
    await list.put(registration(1));
    await list.put(registration(2));
    await expect(list.put(registration(3))).rejects.toThrow("No room");
    await list.put({ ...registration(2), squares: ["1:1"] });
    // The app lost its token, but has the address of before.
    await list.put({ ...registration(1), id: "again" });
    expect([list.size, !!list.get("p1"), !!list.get("again"), list.get("p2")?.squares]).toEqual([2, false, true, ["1:1"]]);
    await list.remove("again");
    await list.put(registration(3));
    expect((await inDatabase()).size).toBe(2);
  });

  it("takes only so many new ones a minute", async () => {
    const list = new Registrations(folder, 1000, 0);
    await expect(list.put(registration(4))).rejects.toThrow("No room");
  });

  it("is written once for many changes, and at once for a phone that signs off", async () => {
    const list = new Registrations(folder, 1000, 1000);
    const written = vi.spyOn(JsonFile.prototype, "write");
    for (let i = 0; i < 50; i++) await list.put(registration(i));
    for (let i = 0; i < 20; i++) list.forget(list.get(`p${i}`)!);
    expect([written.mock.calls.length, list.size]).toEqual([0, 30]);
    await list.remove("p20");
    expect(written).toHaveBeenCalledTimes(1);
    expect(inFile()).toHaveLength(29);
    await list.tidy();
    expect(written).toHaveBeenCalledTimes(2);
    expect((await inDatabase()).size).toBe(29);
  });

  it("lets a phone sign off before all others that wait, and forgets what that one still wanted", async () => {
    const list = new Registrations(folder, 1000, 1000);
    await list.put(registration(0));
    let go = () => {};
    // The first of these is on its way already.
    Object.assign(database, { held: 2, go: new Promise<void>((r) => (go = r)) });
    const all = Promise.allSettled(Array.from({ length: 30 }, (_, i) => list.put(registration(i))));
    await list.remove("p25");
    go();
    expect((await all).flatMap((r, i) => (r.status === "rejected" ? [i] : []))).toEqual([25]);
    expect([list.size, !!list.get("p25"), !!(await inDatabase()).get("p25")]).toEqual([29, false, false]);
  });

  it("doesn't take a phone back that signed off while it was being registered", async () => {
    const list = new Registrations(folder, 1000, 1000);
    const [came, left] = await Promise.allSettled([list.put(registration(0)), list.remove("p0")]);
    expect([came.status, left.status, list.size, (await inDatabase()).size]).toEqual(["rejected", "fulfilled", 0, 0]);
    await list.put(registration(0));
    expect([list.size, (await inDatabase()).size]).toEqual([1, 1]);
  });

  it("is read from the database in parts", async () => {
    const list = new Registrations(folder, 5000, 5000);
    await list.put(registration(0));
    const db = await getDb();
    const rows = Array.from({ length: 4100 }, (_, i) => ({ ...registration(i + 1), squares: '["136:-336"]' }));
    for (let i = 0; i < rows.length; i += 100) await db.insert(pushRegistrations).values(rows.slice(i, i + 100));
    await list.refresh(START);
    expect([list.size, list.in(["136:-336"]).size, list.get("p4100")?.squares]).toEqual([4101, 4101, ["136:-336"]]);
  });
});

it("asks phones that never took a message once, unurgently, and drops those that never do", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  const [real, silent] = [await phone("real", 34, -84), await phone("silent", 34, -84)];
  await phone("made-up", 34, -84);
  await phone("refused", 34, -84);
  vi.useRealTimers();
  service.answer = ({ path }) => (path.endsWith("/made-up") ? 404 : path.endsWith("/refused") ? 403 : path.endsWith("/silent") ? 503 : 201);
  await watcher.look();
  expect(service.all).toEqual([]);
  const looks = async (hours: number) => {
    clock = START + hours * 60 * MINUTE;
    await watcher.look();
    await new Promise((r) => setTimeout(r, 60));
  };
  await looks(0.1);
  expect(messagesFor(real)).toEqual([expect.objectContaining({ t: "check" })]);
  expect(service.all.map((h) => [h.headers.urgency, h.headers.topic])).toEqual([["low", undefined]]);
  expect(watcher.registrations.get("made-up")).toBeUndefined();
  // Its refusals count while others take theirs.
  for (const hours of [7, 14, 21]) {
    issue("Tornado Warning", hours * 60 * MINUTE - 1000, box(34, -84), { expires: iso(START + hours * 60 * MINUTE + 5 * MINUTE) });
    await looks(hours);
  }
  expect(watcher.registrations.get("refused")).toBeUndefined();
  expect(watcher.registrations.get(silent.id)).toBeDefined();
  // It works for others, so two days are enough.
  issue("Tornado Warning", 49 * 60 * MINUTE - 1000, box(34, -84), { expires: iso(START + 50 * 60 * MINUTE) });
  await looks(49);
  await looks(49.1);
  expect(watcher.registrations.get(silent.id)).toBeUndefined();
  // And nothing more for one that has taken any, for as long as it's here.
  await looks(24 * 50);
  expect(messagesFor(real).filter((m) => (m as unknown as { t: string }).t === "check")).toHaveLength(1);
  expect([!!watcher.registrations.get(real.id), watcher.registrations.size]).toEqual([true, 1]);
});

it("drops nobody while the push services take nothing at all", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  for (const id of ["one", "two"]) await phone(id, 34, -84);
  vi.useRealTimers();
  service.answer = () => 503;
  for (const hours of [0, 1, 24, 49, 24 * 5]) {
    clock = START + hours * 60 * MINUTE;
    await watcher.look();
    await new Promise((r) => setTimeout(r, 40));
  }
  expect(watcher.registrations.size).toBe(2);
});

it("never sleeps longer than usual when the clock is put back during a look", async () => {
  for (const back of [1, 10, 60, 6000]) {
    const at = clock;
    const { since } = weather(sky.base);
    const made = new Watcher({ sender: null, registrations: new Registrations(folder), folder, now: () => clock, weather: { ...weather(sky.base), since: (from) => ((clock = at - back * MINUTE), since(from)) } });
    await made.load();
    await made.look();
    clock = at;
    const wait = await made.look();
    expect(wait).toBeLessThanOrEqual(5000);
    expect(wait).toBeGreaterThanOrEqual(0);
    clock = START;
  }
});

describe("browsers", () => {
  const KIND = "KFFC.TO.W.0900";
  type Sent = { t: string; k: string; c?: number; x?: number; at: number };
  const sentTo = (p: Phone) => messagesFor(p) as unknown as Sent[];
  const browser = (id: string, lat: number, lon: number, more = {}) => phone(id, lat, lon, { squares: [smallSquareAt(lat, lon)], ...more } as Wish);
  const topics = (p: Phone) => service.all.filter((h) => h.path.endsWith(`/${p.id}`)).map((h) => h.headers.topic);
  beforeEach(async () => {
    watcher = await start({ browsers: true });
  });

  it("are written to only from their own small square, and told what becomes of a warning; the Android app isn't", async () => {
    const [inside, edge, app] = [await browser("inside", 34, -84), await browser("edge", 34.22, -84), await phone("app", 34, -84)];
    issue("Tornado Warning", MINUTE, box(34, -84), { vtec: `NEW.${KIND}`, ends: iso(START + 60 * MINUTE) });
    issue("Tornado Warning", 10 * MINUTE, box(34, -84), { vtec: `CON.${KIND}`, ends: iso(START + 60 * MINUTE) });
    issue("Tornado Warning", 20 * MINUTE, box(34, -84), { vtec: `EXT.${KIND}`, ends: iso(START + 90 * MINUTE) });
    issue("Tornado Warning", 40 * MINUTE, box(34, -84), { vtec: `CAN.${KIND}`, messageType: "Cancel" });
    await until(START + 50 * MINUTE);
    expect(sentTo(inside).map((m) => [m.t, m.c, m.x && m.x * 1000 - START])).toEqual([["warn", undefined, 60 * MINUTE], ["warn", 1, 90 * MINUTE]]);
    // The same big square, but not touched.
    expect(squareAt(34.22, -84)).toBe(squareAt(34.05, -84));
    expect(sentTo(edge)).toEqual([]);
    expect(messagesFor(app)).toHaveLength(1);
    // All about one warning have one name at the push service, which is another one for each browser and says nothing.
    expect(new Set(topics(inside)).size).toBe(1);
    expect(topics(inside)[0]).toMatch(/^[\w-]{32}$/);
    expect(topics(app)).toEqual([undefined]);
  });

  it("are sent nothing where they aren't served, and nobody makes notes for them", async () => {
    watcher = await start();
    const b = await browser("b", 34, -84);
    issue("Tornado Warning", MINUTE, box(34, -84), { vtec: `NEW.${KIND}` });
    await until(START + 5 * MINUTE);
    expect(sentTo(b)).toEqual([]);
    expect((saved() as { on?: object }).on ?? {}).toEqual({});
  });

  it("hear of an end that wasn't handed over before a restart", async () => {
    const b = await browser("b", 34, -84);
    issue("Tornado Warning", MINUTE, box(34, -84), { vtec: `NEW.${KIND}` });
    await until(START + 5 * MINUTE);
    issue("Tornado Warning", 6 * MINUTE, box(34, -84), { vtec: `EXT.${KIND}`, ends: iso(START + 120 * MINUTE) });
    clock = START + 6 * MINUTE + 1000;
    service.answer = () => null;
    await watcher.look();
    // The process ends here, with the message on its way.
    watcher = await start({ browsers: true });
    await watcher.registrations.refresh(clock);
    service.answer = () => 201;
    await until(START + 8 * MINUTE);
    expect(sentTo(b).map((m) => m.t)).toEqual(["warn", "warn"]);
  });

  it("go by the small squares of a zone, also with a zone known from before there were any", async () => {
    // A corner of the big square 136:-336.
    sky.zones = { "forecast/SCZ001": { type: "Polygon", coordinates: [[[-83.99, 34.01], [-83.96, 34.01], [-83.96, 34.04], [-83.99, 34.04], [-83.99, 34.01]]] } };
    writeFileSync(path.join(folder, "zones.json"), JSON.stringify({ "forecast/SCZ001": { day: dayOf(START), squares: ["136:-336"] } }));
    watcher = await start({ browsers: true });
    const [here, corner] = [await browser("here", 34.02, -83.97), await browser("corner", 34.2, -83.8)];
    issue("Winter Storm Warning", MINUTE, ["SCZ001"], { vtec: "NEW.KFFC.WS.W.0002" });
    await until(START + 3 * MINUTE);
    expect([sentTo(here).length, sentTo(corner).length]).toEqual([1, 0]);
  });

  it("are asked for a sign after 45 quiet days, once a day, before they'd be forgotten", async () => {
    const quiet = await browser("quiet", 34, -84, { seenDay: dayOf(START) - 45 });
    const [heard, app] = [await browser("heard", 34, -84, { seenDay: dayOf(START) - 44 }), await phone("app", 34, -84, { seenDay: dayOf(START) - 45 })];
    await until(START + 2 * MINUTE);
    await vi.waitFor(() => expect(sentTo(quiet).map((m) => m.t)).toEqual(["check"]));
    watcher = await start({ browsers: true });
    await watcher.look();
    await settled();
    expect([sentTo(quiet).length, sentTo(heard).length, messagesFor(app).length]).toEqual([1, 0, 0]);
  });

  it("that never take a message get one more, and leave their place after two days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    const [works, dead] = [await browser("works", 34, -84), await browser("dead", 34, -84)];
    vi.useRealTimers();
    service.answer = ({ path }) => (path.endsWith("/dead") ? 503 : 201);
    await watcher.look();
    expect(service.all).toEqual([]);
    clock = START + 6 * MINUTE;
    await watcher.look();
    await vi.waitFor(() => expect(sentTo(works).map((m) => m.t)).toEqual(["check"]));
    // Known from the file too, and once is enough for one that works.
    await watcher.registrations.tidy();
    watcher = await start({ browsers: true });
    clock = START + 47 * 60 * MINUTE;
    await watcher.look();
    expect(watcher.registrations.size).toBe(2);
    clock = START + 49 * 60 * MINUTE;
    // Something of ours is taken since the server has started: it isn't us.
    await watcher.test("works", 0);
    await watcher.look();
    expect([watcher.registrations.size, !!watcher.registrations.get("works"), sentTo(works).map((m) => m.t), sentTo(dead).length]).toEqual([1, true, ["check", "test"], 0]);
  });

  it("of one push service don't wait for another that doesn't answer", async () => {
    const [other, sender] = [await pushService(() => null), new PushSender(PAIR, Date.now, [])];
    const { p256dh, auth } = phoneKeys();
    const to = (origin: string, i: number) => sender.send({ id: `${i}`, endpoint: `${origin}/fcm/send/${i}`, p256dh, auth }, "{}", origin === other.origin ? 500 : 1, Date.now() + 60_000);
    void Array.from({ length: 1000 }, (_, i) => to(other.origin, i));
    const outcomes = await Promise.all(Array.from({ length: 1000 }, (_, i) => to(service.origin, i)));
    expect(new Set(outcomes)).toEqual(new Set(["taken"]));
    expect(other.mostOpen).toBeLessThanOrEqual(300);
    await other.close();
  });

  it("are reached over HTTP/1.1 at Microsoft's, with the address whole", async () => {
    const asked: { method?: string; url?: string; topic?: unknown; bytes: number }[] = [];
    const edge = createServer((req, res) => {
      let bytes = 0;
      req.on("data", (d: Buffer) => (bytes += d.length)).on("end", () => {
        asked.push({ method: req.method, url: req.url, topic: req.headers.topic, bytes });
        res.writeHead(asked.length === 1 ? 429 : 201, { "Retry-After": "0" }).end();
      });
    });
    await new Promise<void>((r) => edge.listen(0, "127.0.0.1", r));
    // Never the real one: every request goes to the stand-in.
    toMicrosoft.port = (edge.address() as AddressInfo).port;
    const { p256dh, auth } = phoneKeys();
    const outcome = await new PushSender(PAIR, Date.now, [1]).send({ id: "e", endpoint: "https://wns2-test.notify.windows.com/w/?token=abc%2fdef", p256dh, auth }, "{}", 1, Date.now() + 60_000);
    expect(outcome).toBe("taken");
    expect(asked).toEqual([1, 2].map(() => ({ method: "POST", url: "/w/?token=abc%2fdef", topic: undefined, bytes: 105 })));
    edge.closeAllConnections();
    edge.close();
  });
});
