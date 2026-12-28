/**
 * Warnings that come in parts, in every order the parts can be seen: one message cancels some, another goes on with the
 * rest, and a look at the list can fall in between. From the weather service to what the browser shows (push/tell.ts).
 * Nobody may ever be told that a warning is over while it goes on for them.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n/all";
import type { SavedPlace } from "../../alerting/types";
import type { Kept } from "../../push/store";
import { notesFor, type Note, type TellIO } from "../../push/tell";
import { zoneKey } from "../../push/zones";
import { ALL_KINDS, type NwsMessage } from "./news";
import { dayOf, Registrations } from "./registrations";
import { PushSender } from "./send";
import { smallSquareAt } from "./squares";
import { phoneKeys, pushService } from "./testing/phone";
import recorded from "./testing/storms.json";
import { weatherService, type Coming } from "./testing/weather";
import { Watcher } from "./watch";
import { weather } from "./weather";

const [SECOND, MINUTE] = [1000, 60_000];
const START = Date.parse("2026-12-23T18:00:00Z");
const PAIR = {
  publicKey: Buffer.from("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", "base64url"),
  privateKey: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
  contact: "https://example.com",
};
/** What must never be said while it goes on. */
const ALL_CLEAR = /no longer|\bover|ended|isn't on the/i;

let clock = START;
let folder: string;
let sky: Awaited<ReturnType<typeof weatherService>>;
let service: Awaited<ReturnType<typeof pushService>>;
let watcher: Watcher;

beforeEach(async () => {
  clock = START;
  folder = mkdtempSync(path.join(tmpdir(), "sc-push-parts-"));
  vi.stubEnv("DATABASE_URL", `file:${path.join(folder, "test.db")}`);
  (globalThis as { __stormcentralDb?: unknown }).__stormcentralDb = undefined;
  vi.spyOn(console, "error").mockImplementation(() => {});
  sky = await weatherService(() => clock);
  service = await pushService();
  watcher = await start();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all([sky.close(), service.close()]);
  await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

async function start() {
  const made = new Watcher({ sender: new PushSender(PAIR, () => clock, [1, 1, 1]), registrations: new Registrations(folder, 1000, 1000), weather: weather(sky.base), folder, now: () => clock, browsers: true });
  await made.load();
  return made;
}

type Place = SavedPlace & { zones?: string[] };

async function browser(id: string, places: Place[]) {
  const keys = phoneKeys();
  await watcher.registrations.put({ id, endpoint: `${service.origin}/fcm/send/${id}`, p256dh: keys.p256dh, auth: keys.auth, squares: [...new Set(places.map((p) => smallSquareAt(p.lat, p.lon)))], kinds: ALL_KINDS, level: 1, seenDay: dayOf(clock) });
  const kept: Partial<Kept> = {
    config: { settings: { enabled: true, level: "warnings", watchCurrent: false }, places, units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" },
    zonesAt: START,
    zones: Object.fromEntries(places.map((p) => [zoneKey(p), p.zones ?? []])),
  };
  let screen: Note[] = [];
  const io: TellIO = {
    now: () => clock,
    serverTime: async () => clock,
    store: { get: async (k) => structuredClone(kept[k]), set: async (k, v) => void (kept[k] = structuredClone(v)) },
    alertsAt: async () => null,
    showing: async () => screen.map((n) => ({ tag: n.data.tag, title: n.title, body: n.body })),
  };
  let read = 0;
  const show = async (messages: { body: Buffer }[]) => {
    const said: string[] = [];
    for (const { body } of messages) {
      const { notes, later } = await notesFor(keys.read(body), io);
      for (const n of notes) screen = [...screen.filter((s) => s.data.tag !== n.data.tag && !n.instead?.includes(s.data.tag)), n];
      await later();
      said.push(...notes.map((n) => `${n.silent ? "" : "!"}${n.title} | ${n.body}`));
    }
    return said;
  };
  const fresh = () => {
    const mine = service.all.filter((h) => h.path.endsWith(`/${id}`));
    const those = mine.slice(read);
    read = mine.length;
    return those;
  };
  return {
    /** What came, shown one by one. */
    hears: () => show(fresh()),
    /** It was off: of those with one topic, the push service kept the last (RFC 8030, section 5.4). */
    wakes: () => show([...new Map(fresh().map((h, i) => [h.headers.topic ?? i, h])).values()]),
    ttl: () => fresh().map((h) => Number(h.headers.ttl)),
    screen: () => screen.map((n) => `${n.title} | ${n.body}`),
  };
}

const settled = () => vi.waitFor(() => expect((JSON.parse(readFileSync(path.join(folder, "told.json"), "utf8")) as { unsent: string[]; before?: object }).unsent).toEqual([]), { timeout: 20_000, interval: 1 }).then(() => new Promise((r) => setTimeout(r, 5)));
async function until(time: number) {
  while (clock < time) {
    const pause = await watcher.look();
    await settled();
    clock += Math.max(SECOND, pause);
  }
}

let number = 0;
const iso = (time: number) => `${new Date(time).toISOString().slice(0, 19)}Z`;
/** A message with its time and its place in the list, both ms after the start. */
function issue(event: string, at: number, area: [west: number, east: number] | string[], vtec: string, { out = at, lasts = 60 * MINUTE, ...more }: { out?: number; lasts?: number } & Partial<NwsMessage["properties"]> = {}) {
  const zones = typeof area[0] === "string" ? (area as string[]) : null;
  const [w, e] = area as [number, number];
  sky.messages.push({
    out: START + out,
    geometry: zones ? null : { type: "Polygon", coordinates: [[[w, 33.8], [e, 33.8], [e, 34.2], [w, 34.2], [w, 33.8]]] },
    properties: {
      id: `urn:oid:${++number}`,
      event,
      sent: iso(START + at),
      effective: iso(START + at),
      expires: iso(START + lasts),
      ends: iso(START + lasts),
      messageType: vtec.startsWith("CAN") ? "Cancel" : "Update",
      severity: "Severe",
      headline: `Message ${number}`,
      parameters: { VTEC: [`/O.${vtec}.000000T0000Z-000000T0000Z/`] },
      ...(zones && { affectedZones: zones.map((z) => `https://api.weather.gov/zones/forecast/${z}`) }),
      ...more,
    },
  } as Coming);
}

/** When the two messages of 14 minutes later reach the list: the one that cancels a part, and the one that goes on. */
const ORDERS: [name: string, cancel: number, goesOn: number][] = [
  ["together", 0, 0],
  ["the cancellation 8 s earlier", 0, 8],
  ["the cancellation 25 s earlier", 0, 25],
  ["the cancellation 40 s earlier", 0, 40],
  ["the cancellation 3 minutes earlier", 0, 180],
  ["the cancellation later", 8, 0],
];
const LATER = 15 * MINUTE;

describe.each([["Tornado Warning", "TO"], ["Severe Thunderstorm Warning", "SV"], ["Flash Flood Warning", "FF"]])("a %s that goes on in a smaller outline", (event, code) => {
  const V = `KFFC.${code}.W.0051`;
  it.each(ORDERS)("%s", async (_, cancel, goesOn) => {
    const [inside, left, close] = [await browser("inside", [{ id: "i", name: "Inside", lat: 34.02, lon: -83.72 }]), await browser("left", [{ id: "l", name: "Left", lat: 34.02, lon: -84.27 }]), await browser("close", [{ id: "c", name: "Close", lat: 34.02, lon: -84.415 }])];
    issue(event, MINUTE, [-84.4, -83.6], `NEW.${V}`);
    await until(START + 3 * MINUTE);
    expect((await inside.hears())[0]).toMatch(new RegExp(`^!${event}: Inside \\| ${{ "Tornado Warning": "Take cover now\\. ", "Flash Flood Warning": "Move to higher ground now\\. " }[event] ?? ""}Until 2 PM EST\\.`));
    await Promise.all([left.hears(), close.hears()]);
    issue(event, LATER, [-84.4, -84.01], `CAN.${V}`, { out: LATER + cancel * SECOND });
    issue(event, LATER, [-84.01, -83.6], `CON.${V}`, { out: LATER + goesOn * SECOND });
    await until(START + LATER + 5 * MINUTE);
    for (const b of [inside, left, close]) expect(await b.hears()).toEqual([]);
    // It goes on for longer: said in the note that is there, without a sound.
    issue(event, LATER + 6 * MINUTE, [-84.01, -83.6], `EXT.${V}`, { lasts: 100 * MINUTE });
    await until(START + LATER + 8 * MINUTE);
    expect(await inside.hears()).toEqual([expect.stringMatching(new RegExp(`^${event}: Inside \\| ${{ "Tornado Warning": "Take cover now\\. ", "Flash Flood Warning": "Move to higher ground now\\. " }[event] ?? ""}Until 2:40 PM EST\\.`))]);
    for (const line of [...(await left.hears()), ...(await close.hears())]) expect(line).not.toMatch(ALL_CLEAR);
    // And with a sound when it gets worse.
    issue(event, LATER + 10 * MINUTE, [-84.01, -83.6], `CON.${V}`, { lasts: 100 * MINUTE, description: "THIS IS A PARTICULARLY DANGEROUS SITUATION." });
    await until(START + LATER + 12 * MINUTE);
    expect((await inside.hears()).at(-1)).toMatch(new RegExp(`^!${event}: Inside \\| ${event === "Flash Flood Warning" ? "Move to higher ground" : "Take cover"} now\\. Until \\S+ PM EST\\. Particularly dangerous situation\\.`));
    expect(inside.screen()).toHaveLength(1);
  });
});

it("a warning that is cancelled in part before it could be sent is still told of when the rest goes on", async () => {
  const inside = await browser("inside", [{ id: "i", name: "Inside", lat: 34.02, lon: -83.72 }]);
  await until(START + 1000);
  // The push service is down for the first look, and the cancellation is there at the next.
  service.answer = () => 503;
  issue("Tornado Warning", 10 * SECOND, [-84.4, -83.6], "NEW.KFFC.TO.W.0052");
  issue("Tornado Warning", 12 * SECOND, [-84.4, -84.01], "CAN.KFFC.TO.W.0052", { out: 16 * SECOND });
  issue("Tornado Warning", 12 * SECOND, [-84.01, -83.6], "CON.KFFC.TO.W.0052", { out: 26 * SECOND });
  const sender = new PushSender(PAIR, () => clock, [40, 40, 40, 40]);
  watcher = new Watcher({ sender, registrations: watcher.registrations, weather: weather(sky.base), folder, now: () => clock, browsers: true });
  await watcher.load();
  for (const at of [11, 17]) {
    clock = START + at * SECOND;
    await watcher.look();
  }
  await new Promise((r) => setTimeout(r, 100));
  service.answer = () => 201;
  clock = START + 27 * SECOND;
  await watcher.look();
  await settled();
  expect((await inside.hears())[0]).toMatch(/^!Tornado Warning: Inside/);
});

describe("what a warning has gained is told, while an earlier message about it still waits", () => {
  const LONG = Array<number>(1000).fill(30);
  const V = "KFFC.TO.W.0060";
  const at = (id: string, lon: number) => browser(id, [{ id: "p", name: id, lat: 34.02, lon }]);
  async function look(...seconds: number[]) {
    for (const s of seconds) {
      clock = START + s * SECOND;
      await watcher.look();
      await new Promise((r) => setTimeout(r, 60));
    }
  }
  beforeEach(async () => {
    await until(START + 1000);
    watcher = new Watcher({ sender: new PushSender(PAIR, () => clock, LONG), registrations: watcher.registrations, weather: weather(sky.base), folder, now: () => clock, browsers: true });
    await watcher.load();
  });

  it("for one phone alone", async () => {
    const [inside, grown] = [await at("inside", -83.72), await at("grown", -83.45)];
    await at("bad", -83.72);
    service.answer = (h) => (h.path.endsWith("/bad") ? 503 : 201);
    issue("Tornado Warning", 10 * SECOND, [-84.4, -83.6], `NEW.${V}`);
    issue("Tornado Warning", 300 * SECOND, [-84.01, -83.3], `CON.${V}`);
    await look(11, 17);
    expect((await inside.hears())[0]).toMatch(/^!Tornado Warning: inside/);
    expect(await grown.hears()).toEqual([]);
    await look(301, 306);
    expect((await grown.hears())[0]).toMatch(/^!Tornado Warning: grown/);
    for (const line of await inside.hears()) expect(line).toMatch(/^Tornado Warning: inside/);
    service.answer = () => 201;
    await settled();
  });

  it("for everybody, with a part cancelled in the same look", async () => {
    const [inside, grown] = [await at("inside", -83.72), await at("grown", -83.45)];
    service.answer = () => 503;
    issue("Tornado Warning", 10 * SECOND, [-84.4, -83.6], `NEW.${V}`);
    issue("Tornado Warning", 300 * SECOND, [-84.4, -84.01], `CAN.${V}`);
    issue("Tornado Warning", 300 * SECOND, [-84.01, -83.3], `CON.${V}`);
    await look(11, 17, 301, 306);
    service.answer = () => 201;
    await settled();
    expect((await inside.hears()).filter((s) => s.startsWith("!"))).toHaveLength(1);
    expect((await grown.hears())[0]).toMatch(/^!Tornado Warning: grown/);
  });
});

describe("a warning for counties and zones, in parts", () => {
  const square = (w: number, e: number) => ({ type: "Polygon", coordinates: [[[w, 33.5], [e, 33.5], [e, 34.5], [w, 34.5], [w, 33.5]]] });
  /** At the border of the two zones, in the first. */
  const HOME: Place = { id: "h", name: "Home", lat: 34.02, lon: -84.03, zones: ["GAZ001"] };
  const FAR: Place = { id: "f", name: "Far", lat: 34.02, lon: -84.8, zones: ["GAZ001"] };
  const NEXT: Place = { id: "n", name: "Next", lat: 34.02, lon: -83.3, zones: ["GAZ002"] };
  const winter = (at: number, action: string, zones: string[], more = {}) => issue("Winter Storm Warning", at, zones, `${action}.KFFC.WS.W.0012`, { lasts: 20 * 60 * MINUTE, ...more });
  beforeEach(() => void (sky.zones = { "forecast/GAZ001": square(-85, -84.02), "forecast/GAZ002": square(-84.02, -83) }));
  const T = 120 * MINUTE;

  it.each([...ORDERS, ["the cancellation alone", 0, Infinity] as const])("%s: nobody hears that it's over", async (_, cancel, goesOn) => {
    const [home, far, next] = [await browser("home", [HOME]), await browser("far", [FAR]), await browser("next", [NEXT])];
    winter(MINUTE, "NEW", ["GAZ001", "GAZ002"]);
    await until(START + 3 * MINUTE);
    for (const b of [home, far, next]) expect((await b.hears()).filter((s) => s.startsWith("!"))).toHaveLength(1);
    winter(T, "CAN", ["GAZ002"], { out: T + cancel * SECOND });
    if (goesOn < Infinity) winter(T, "CON", ["GAZ001"], { out: T + goesOn * SECOND });
    clock = START + T - 5000;
    await until(START + T + 5 * MINUTE);
    winter(T + 6 * MINUTE, "EXT", ["GAZ001"], { lasts: 26 * 60 * MINUTE });
    await until(START + T + 8 * MINUTE);
    for (const b of [home, far]) expect(await b.hears()).toEqual([expect.stringMatching(/^Winter Storm Warning: (Home|Far) \| Until Thu (3 PM EST|8 PM)\./)]);
    for (const line of await next.hears()) expect(line).not.toMatch(ALL_CLEAR);
    expect(home.screen()).toHaveLength(1);
  });

  it("two messages for two zones: each place hears its own, once, awake or not", async () => {
    const homes = await Promise.all(Array.from({ length: 8 }, (_, i) => browser(`home${i}`, [HOME])));
    const asleep = await Promise.all(Array.from({ length: 8 }, (_, i) => browser(`asleep${i}`, [HOME])));
    const [two, twoAsleep] = [await browser("two", [FAR, NEXT]), await browser("two-asleep", [FAR, NEXT])];
    winter(MINUTE, "NEW", ["GAZ001"]);
    winter(MINUTE, "NEW", ["GAZ002"]);
    await until(START + 3 * MINUTE);
    for (const b of homes) await b.hears();
    for (const b of asleep) await b.wakes();
    for (const b of [...homes, ...asleep]) expect(b.screen()).toEqual([expect.stringMatching(/^Winter Storm Warning: Home/)]);
    expect((await two.hears()).filter((s) => s.startsWith("!"))).toHaveLength(2);
    await twoAsleep.wakes();
    for (const b of [two, twoAsleep]) expect(b.screen().map((s) => s.split(" |")[0]).sort()).toEqual(["Winter Storm Warning: Far", "Winter Storm Warning: Next"]);
  });

  it("are kept for a browser that is off until they end, a day at most", async () => {
    const far = await browser("far", [FAR]);
    winter(MINUTE, "NEW", ["GAZ001"]);
    winter(MINUTE, "NEW", ["GAZ001"], { parameters: { VTEC: ["/O.NEW.KFFC.WS.W.0013.000000T0000Z-000000T0000Z/"] }, ends: iso(START + 72 * 60 * MINUTE) });
    await until(START + 3 * MINUTE);
    const [short, long] = far.ttl().sort((a, b) => a - b);
    expect(short).toBeGreaterThan(19.9 * 3600);
    expect(short).toBeLessThan(20 * 3600);
    expect(long).toBe(86_400);
  });

  it("don't wait for a zone whose outline doesn't come", async () => {
    const [far, next] = [await browser("far", [FAR]), await browser("next", [NEXT])];
    // Known from before.
    winter(MINUTE, "NEW", ["GAZ001"]);
    await until(START + 3 * MINUTE);
    await far.hears();
    sky.trouble = (asked) => (asked.endsWith("GAZ002") ? "silent" : null);
    winter(4 * MINUTE, "NEW", ["GAZ001", "GAZ002"], { parameters: { VTEC: ["/O.NEW.KFFC.WS.W.0014.000000T0000Z-000000T0000Z/"] } });
    clock = START + 4 * MINUTE + 1000;
    await watcher.look();
    const from = Date.now();
    await vi.waitFor(async () => expect((await far.hears())[0]).toMatch(/^!Winter Storm Warning: Far/), { timeout: 3000, interval: 5 });
    expect(Date.now() - from).toBeLessThan(2000);
    expect(await next.hears()).toEqual([]);
  });
});

it("the messages recorded on December 22, 2026, with every cancellation a look earlier than the rest", async () => {
  const storms = recorded as unknown as Coming[];
  const lines = new Map<string, string[]>();
  for (const early of [false, true]) {
    service.all.length = 0;
    sky.messages = storms.map((m) => {
      const cancels = m.properties.messageType === "Cancel";
      return { ...m, properties: { ...m.properties, replacedBy: undefined }, ...(early && !cancels && m.properties.messageType === "Update" && { out: Date.parse(m.properties.sent) + 8000 }) };
    });
    clock = Date.parse("2026-12-22T23:39:00Z");
    rmSync(path.join(folder, "told.json"), { force: true });
    watcher = await start();
    const homes = await Promise.all(
      storms.map(({ geometry }, i) => {
        const ring = (geometry as { coordinates: number[][][] }).coordinates[0]!.slice(1);
        const [lon, lat] = [0, 1].map((axis) => ring.reduce((sum, point) => sum + point[axis]!, 0) / ring.length) as [number, number];
        return browser(`${early}-${i}`, [{ id: "p", name: "Home", lat, lon }]);
      }),
    );
    await until(Date.parse("2026-12-23T00:40:00Z"));
    const all = (await Promise.all(homes.map((h) => h.hears()))).flat();
    for (const line of all) expect(line).not.toMatch(ALL_CLEAR);
    lines.set(String(early), all.filter((s) => s.startsWith("!")).sort());
  }
  expect(lines.get("false")!.length).toBeGreaterThan(20);
  // Nobody loses a loud one by the order.
  expect(lines.get("true")).toEqual(lines.get("false"));
}, 60_000);
