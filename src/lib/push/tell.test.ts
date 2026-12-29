import { describe, expect, it, vi } from "vitest";
import { checkWarnings, type EngineIO } from "../alerting/engine";
import "../i18n/all";
import { normalizeAlert } from "../alerts";
import { dangerLevel, eventOf, NAMED_ONLY } from "../alerting/told";
import type { WatchConfig } from "../alerting/types";
import type { WeatherAlert } from "../api/types";
import { inForce, noteChanges, noteNews, packNews, readMessage, type NwsMessage, type StillOn, type ToldAreas } from "../server/push/news";
import list from "../server/push/testing/for-phones.json";
import { covers, kmToEdge, readPush } from "./message";
import { registrationOf } from "./registration";
import type { Kept, PushConfig, Store } from "./store";
import { listedIn, notesFor, type Note, type TellIO } from "./tell";
import { shareTold } from "./told-here";
import { zoneKey, zonesFor } from "./zones";

/** The device's time zone, wherever the tests run. */
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

const NOW = Date.parse("2026-05-20T21:00:00Z");
const MINUTE = 60_000;
const HOME = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
const WORK = { id: "work", name: "Work", lat: 35.23, lon: -97.41 };
const CONFIG: PushConfig = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [HOME], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" };

describe("messages from our server", () => {
  // The Android app reads the same list (PushMessageTest.java).
  it.each(list.warnings)("$name: becomes what the weather service sent", ({ from, text, covers: inside, not }) => {
    const m = readPush(text);
    // Browsers never get one that's too long: it's cut for them (cutNews).
    if (JSON.parse(text).p) return expect(m).toEqual({ kind: "look" });
    if (m.kind !== "warn") throw new Error(m.kind);
    const real = normalizeAlert({ ...(from as unknown as Parameters<typeof normalizeAlert>[0]), geometry: null });
    expect(m.alert.event).toBe(real.event);
    expect(dangerLevel(m.alert)).toBe(dangerLevel(real));
    // An emergency that's only named goes out as 3, which older versions of the Android app check.
    // They know no orders in civil emergency messages either: those go out as 0.
    expect(JSON.parse(text).d).toBe(real.order ? 0 : dangerLevel(real) === NAMED_ONLY ? 3 : dangerLevel(real));
    expect(eventOf(m.alert, () => undefined).slice(5)).toBe(m.event.slice(5));
    expect(Date.parse(m.alert.sent)).toBe(Math.round(Date.parse(real.sent) / 1000) * 1000);
    const is = (p: unknown) => (Array.isArray(p) ? covers(m, { lat: p[0] as number, lon: p[1] as number }, []) : covers(m, HOME, [p as string]));
    expect(inside.map(is)).toEqual(inside.map(() => true));
    expect(not.map(is)).toEqual(not.map(() => false));
  });

  it("asks to be looked at when they make no sense", () => {
    for (const text of [undefined, "", "{}", "null", "[]", '{"v":2,"t":"warn"}', '{"v":1,"t":"warn"}', '{"v":1,"t":"news","at":1}', '{"v":1,"t":"warn","p":1,"at":1}']) expect(readPush(text)).toEqual({ kind: "look" });
  });

  it("counts a place right on the outline in, as the page does", () => {
    const rings = [[[-97.5, 35.3], [-97.3, 35.3], [-97.3, 35.5], [-97.5, 35.5], [-97.5, 35.3]]];
    const at = (lat: number, lon: number) => covers({ rings, zones: [] }, { lat, lon }, undefined);
    expect([at(35.3, -97.4), at(35.4, -97.5), at(35.5, -97.4), at(35.4, -97.3)]).toEqual([true, true, true, true]);
    expect([at(35.2999, -97.4), at(35.4, -97.2999)]).toEqual([false, false]);
  });

  it("knows how far the edge is", () => {
    const rings = [[[-97.5, 35.3], [-97.3, 35.3], [-97.3, 35.5], [-97.5, 35.5], [-97.5, 35.3]]];
    expect(kmToEdge(rings, { lat: 35.2, lon: -97.4 })).toBeCloseTo(11.1, 1);
    expect(kmToEdge([[[179.9, 0], [-179.9, 0], [-179.9, 1], [179.9, 1], [179.9, 0]]], { lat: 0.5, lon: -179.8 })).toBeCloseTo(11.1, 1);
  });
});

let made = 0;
/** One device, and the server that writes to it, with the clock in minutes after 21:00. */
function device(cfg: PushConfig | undefined = CONFIG) {
  const kept: Partial<Kept> = { config: cfg };
  const store: Store = { get: async (k) => structuredClone(kept[k]), set: async (k, v) => void (kept[k] = structuredClone(v)) };
  let now = NOW;
  /** How fast its clock is, and whether our server can be reached. */
  let fast = 0;
  let net = true;
  let screen: Note[] = [];
  const io: TellIO = {
    now: () => now + fast,
    serverTime: async () => (net ? now : null),
    store,
    alertsAt: vi.fn(async () => null),
    showing: async () => screen.map((n) => ({ tag: n.data.tag, title: n.title, body: n.body })),
  };
  const told: ToldAreas = {};
  const on: StillOn = {};
  /** What our server sends about these messages, `late` minutes on the way. */
  const from = (messages: NwsMessage[]) => {
    const read = messages.map((f) => readMessage(f, now));
    const news = inForce(read).flatMap((m) => noteNews(told, m, now, true) ?? []);
    const changes = noteChanges(on, read, news, told, now);
    return [...news.map((n) => packNews(n, now)), ...changes.map((c) => packNews(c, now, true))];
  };
  const push = async (text: string | undefined) => {
    const { notes, later } = await notesFor(text, io);
    for (const n of notes) screen = [...screen.filter((s) => s.data.tag !== n.data.tag && !n.instead?.includes(s.data.tag)), n];
    await later();
    return notes.map((n) => `${n.silent ? "" : "!"}${n.title} | ${n.body}`);
  };
  return { kept, io, push, from, at: (m: number) => (now = NOW + m * MINUTE), screen: () => screen, store, clock: (minutes: number, connected = true) => void ([fast, net] = [minutes * MINUTE, connected]) };
}

type Box = [w: number, s: number, e: number, n: number];
const AROUND: Box = [-97.6, 35.1, -97.3, 35.4];
/** North of both places, a few miles. */
const NORTH: Box = [-97.6, 35.25, -97.3, 35.5];
function warning(action: string, sent: number, ends: number, box: Box, event = "Tornado Warning", number = "TO.W.0051", more: Partial<NwsMessage["properties"]> = {}): NwsMessage {
  const [w, s, e, n] = box;
  const iso = (minutes: number) => `${new Date(NOW + (minutes - 300) * MINUTE).toISOString().slice(0, 19)}-05:00`;
  return {
    geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    properties: { id: `m${++made}`, event, sent: iso(sent), effective: iso(sent), expires: iso(ends), ends: iso(ends), messageType: action === "CAN" ? "Cancel" : "Alert", headline: "For Cleveland County", ...more, parameters: { VTEC: [`/O.${action}.KOUN.${number}.260520T2100Z-260520T2200Z/`], ...more.parameters } } as NwsMessage["properties"],
  };
}

describe("what a browser shows", () => {
  it("a warning for a place here, with a sound, and no second one for it", async () => {
    const d = device();
    const [text] = d.from([warning("NEW", 0, 45, AROUND)]);
    expect(await d.push(text)).toEqual(["!Tornado Warning: Home | Take cover now. Until 4:45 PM. For Cleveland County"]);
    // The same message twice, as after a restart of the server: the same words, without a sound.
    expect(await d.push(text)).toEqual(["Tornado Warning: Home | Take cover now. Until 4:45 PM. For Cleveland County"]);
    expect(d.screen()).toHaveLength(1);
  });

  it("one's own place and the town on the screen: one's own says it, by its name, and always when the warning comes to it (alerting/my-place)", async () => {
    const own = { id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44 };
    const looking = { id: "looking", name: "Moore, OK", lat: 35.34, lon: -97.49 };
    const cfg = (places: PushConfig["places"]): PushConfig => ({ ...CONFIG, settings: { ...CONFIG.settings, watchCurrent: true }, places });
    const titles = (notes: string[]) => notes.map((n) => n.split(" | ")[0]).sort();
    const both = device(cfg([own, looking]));
    const [text] = both.from([warning("NEW", 0, 45, AROUND)]);
    for (const first of ["!", ""]) expect(titles(await both.push(text))).toEqual([`${first}Tornado Warning: Norman, OK`]);
    expect(both.screen()).toHaveLength(1);
    // It's on the screen alone, and has been told for one's own: without a sound, and never nothing at all.
    both.kept.config = cfg([{ ...own, lat: 34 }, looking]);
    expect(titles(await both.push(text))).toEqual(["Tornado Warning: Moore, OK"]);
    // Saved, it's told for itself.
    both.kept.config = cfg([{ ...own, lat: 34 }, { ...looking, id: "m" }]);
    for (const first of ["!", ""]) expect(titles(await both.push(text))).toEqual([`${first}Tornado Warning: Moore, OK`]);

    const d = device(cfg([own, looking]));
    const [north] = d.from([warning("NEW", 0, 45, NORTH)]);
    expect(titles(await d.push(north))).toEqual(["!Tornado Warning: Moore, OK"]);
    d.at(5);
    const [wider] = d.from([warning("CON", 5, 45, AROUND)]);
    expect(titles(await d.push(wider ?? text))).toContain("!Tornado Warning: Norman, OK");
  });

  it("one for the example's place by its name, and never as theirs", async () => {
    const d = device({ ...CONFIG, settings: { ...CONFIG.settings, watchCurrent: true }, places: [{ id: "current", name: "Norman, OK", lat: 35.22, lon: -97.44, example: true }] });
    const texts = d.from([warning("NEW", 0, 45, AROUND)]);
    expect(await d.push(texts[0])).toEqual(["!Norman, OK: Tornado Warning | Until 4:45 PM. If you're there: take cover now. For Cleveland County. Is this your place? Say where you are."]);
    // The app opens with it as the example it is.
    expect(d.screen()[0]!.data.place).toMatchObject({ example: true });
    expect(await d.push(undefined)).toEqual(["!New weather alert near Norman, OK | Open Storm Central to see whether it's for you."]);
  });

  it("a flood with its river and its crest, and a second one that is no worse without a sound", async () => {
    const d = device();
    const at = (n: string, where: string, level: string) => warning("NEW", 0, 45, AROUND, "Flood Warning", `FL.W.00${n}`, { description: `* WHAT...Minor flooding is occurring and ${level} flooding is\nforecast.\n\n* WHERE...${where}.\n\n* ADDITIONAL DETAILS...\n- Forecast...The river is expected to rise to a crest of 28.3 feet\ntomorrow evening.\n- Flood stage is 10.0 feet.` });
    const one = at("12", "Passaic River at Pine Brook", "major");
    const [brook, falls, other] = d.from([one, at("18", "Passaic River at Little Falls", "moderate"), at("15", "Ramapo River near Mahwah", "minor")]);
    expect(await d.push(brook)).toEqual(["!Flood Warning: Home | Major flooding forecast: Passaic River at Pine Brook. Highest tomorrow evening. It's flooding already. Many buildings and roads can be under water. Until 4:45 PM. Never drive or walk through water on a road."]);
    // Only by the weather service's list: the one that rang has to be on there still.
    d.io.alertsAt = async (_p, now) => listedIn({ features: [one] as unknown as Parameters<typeof listedIn>[0]["features"] }, now);
    expect(await d.push(falls)).toEqual([expect.stringMatching(/^Flood Warning: Home \| Moderate flooding forecast: Passaic River at Little Falls/)]);
    d.io.alertsAt = async () => null;
    expect(await d.push(other)).toEqual([expect.stringMatching(/^!Flood Warning: Home \| Minor flooding now: Ramapo River near Mahwah/)]);
    expect(d.screen()).toHaveLength(3);
  });

  it("one the page has told already only silently", async () => {
    const d = device();
    const [text] = d.from([warning("NEW", 0, 45, AROUND)]);
    const kv = new Map([["seen-alerts", JSON.stringify({ "2026.KOUN.TO.W.0051@home": NOW + 45 * MINUTE })], ["seen-alert-levels", JSON.stringify({ "2026.KOUN.TO.W.0051@home": 0 })]]);
    await shareTold({ now: () => NOW, kvGet: (k) => kv.get(k) ?? null, kvSet: (k, v) => void kv.set(k, v) }, d.store);
    expect(await d.push(text)).toEqual(["Tornado Warning: Home | Take cover now. Until 4:45 PM. For Cleveland County"]);
    // And the other way round: the page knows what came here.
    const [next] = d.from([warning("NEW", 1, 45, AROUND, "Flash Flood Warning", "FF.W.0007")]);
    await d.push(next);
    await shareTold({ now: () => NOW, kvGet: (k) => kv.get(k) ?? null, kvSet: (k, v) => void kv.set(k, v) }, d.store);
    expect(kv.get("seen-alerts")).toContain("2026.KOUN.FF.W.0007@home");
  });

  it("one the page takes down only by two lists from after it came, a minute apart", async () => {
    const d = device();
    await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]);
    const kv = new Map<string, string>();
    let listed = 0;
    const replace = vi.fn();
    const page: EngineIO = {
      now: () => d.io.now(),
      kvGet: (k) => kv.get(k) ?? null,
      kvSet: (k, v) => void kv.set(k, v),
      fetchAlerts: async () => [],
      fetchForecast: () => Promise.reject(new Error("not asked")),
      fetchAir: () => Promise.reject(new Error("not asked")),
      notify: () => true,
      replace,
      listAt: () => NOW + listed * MINUTE,
      turn: async (tell) => {
        await shareTold(page, d.store);
        return tell();
      },
    };
    const taken = async (at: number, list: number) => {
      d.at(at);
      listed = list;
      replace.mockClear();
      await checkWarnings({ ...CONFIG, rules: [], drone: {} } as unknown as WatchConfig, page);
      return replace.mock.calls.length > 0;
    };
    // The page's own list is from before the warning, and the next one from between its two messages.
    expect([await taken(1, -2), await taken(2, 1.5), await taken(2, 1.5), await taken(3, 2.4)]).toEqual([false, false, false, false]);
    expect(await taken(4, 3.8)).toBe(true);
  });

  it("in place of the one the page has shown, also when the place has moved on since", async () => {
    const at = { ...HOME, id: "current", name: "My location" };
    const d = device({ ...CONFIG, settings: { ...CONFIG.settings, watchCurrent: true }, places: [at] });
    const [text] = d.from([warning("NEW", 0, 45, AROUND)]);
    await d.push(text);
    const [{ data }] = d.screen() as [Note];
    expect(d.kept.spots).toEqual({ "2026.KOUN.TO.W.0051@current": "35.220,-97.440" });
    // The page takes that over, and what it told first counts here.
    const kv = new Map<string, string>();
    await shareTold({ now: () => NOW, kvGet: (k) => kv.get(k) ?? null, kvSet: (k, v) => void kv.set(k, v) }, d.store);
    expect(JSON.parse(kv.get("seen-alert-spots")!)).toEqual(d.kept.spots);
    d.kept.config = { ...d.kept.config!, places: [{ ...at, lat: 35.25, lon: -97.5 }] };
    d.at(20);
    await d.push(d.from([warning("EXT", 20, 75, AROUND)])[0]);
    expect(d.screen().map((n) => [n.data.tag, n.body.slice(0, 29)])).toEqual([[data.tag, "Take cover now. Until 5:15 PM"]]);
  });

  it("silently one that was told of the place before it was saved", async () => {
    const at = { ...HOME, id: "current" };
    const settings = { ...CONFIG.settings, watchCurrent: true };
    const d = device({ ...CONFIG, settings, places: [at] });
    const [text] = d.from([warning("NEW", 0, 45, AROUND)]);
    expect(await d.push(text)).toEqual([expect.stringMatching(/^!/)]);
    d.kept.config = { ...CONFIG, settings, places: [at, { ...HOME, id: "new" }] };
    expect(await d.push(text)).toEqual([expect.stringMatching(/^Tornado Warning: Home/)]);
    expect(d.screen()).toHaveLength(1);
  });

  it("with a sound at home, one that My location was told of a kilometer away before it was extended to home", async () => {
    const home = { ...HOME, lat: 35.23 };
    const settings = { ...CONFIG.settings, watchCurrent: true };
    const at = (lat: number) => ({ ...CONFIG, settings, places: [{ id: "current", name: "My location", lat, lon: HOME.lon }, home] });
    const d = device(at(35.24));
    const code = { VTEC: ["/O.NEW.KOUN.HW.W.0003.260520T2100Z-260521T1200Z/"] };
    const [first] = d.from([warning("NEW", 0, 300, [-97.6, 35.235, -97.3, 35.5], "High Wind Warning", "HW.W.0003", { parameters: code })]);
    expect((await d.push(first)).filter((n) => n.startsWith("!"))).toEqual([expect.stringContaining("My location")]);
    d.kept.config = at(35.23);
    d.at(20);
    const [wider] = d.from([warning("EXA", 20, 300, AROUND, "High Wind Warning", "HW.W.0003", { parameters: { VTEC: ["/O.EXA.KOUN.HW.W.0003.260520T2100Z-260521T1200Z/"] } })]);
    expect((await d.push(wider)).filter((n) => n.startsWith("!"))).toEqual([expect.stringMatching(/^!High Wind Warning: Home/)]);
  });

  it("one sound for two places", async () => {
    const d = device({ ...CONFIG, places: [HOME, WORK] });
    expect((await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0])).map((s) => s.split(" |")[0])).toEqual(["Tornado Warning: Work", "!Tornado Warning: Home"]);
  });

  it("a worse one again with a sound, in place of the first", async () => {
    const d = device();
    await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]);
    d.at(5);
    const [worse] = d.from([warning("CON", 5, 45, AROUND, "Tornado Warning", "TO.W.0051", { description: "THIS IS A TORNADO EMERGENCY FOR NORMAN." })]);
    expect((await d.push(worse))[0]).toMatch(/^!Tornado Emergency: Home \| Take cover now\. Until 4:45 PM/);
    expect(d.screen()).toHaveLength(1);
  });

  it("an emergency by its words only with a sound, as an update two hours later", async () => {
    const d = device();
    const flood = (action: string, minute: number, description: string) => d.from([warning(action, minute, 300, AROUND, "Flash Flood Warning", "FF.W.0066", { description, parameters: { flashFloodDamageThreat: ["CONSIDERABLE"] } })]);
    expect(await d.push(flood("NEW", 0, "Flash flooding is ongoing.")[0])).toEqual([expect.stringMatching(/^!Flash Flood Warning: Home/)]);
    d.at(120);
    expect(await d.push(flood("CON", 120, "A Flash Flood Emergency remains in effect for areas along the \nGuadalupe River.")[0])).toEqual([expect.stringMatching(/^!Flash Flood Emergency: Home/)]);
    expect(d.screen()).toHaveLength(1);
  });

  it("the real emergency with a sound after one that was only named, and once", async () => {
    const d = device();
    const flood = (action: string, minute: number, description: string, parameters = {}) => d.from([warning(action, minute, 300, AROUND, "Flash Flood Warning", "FF.W.0066", { description, parameters })]);
    expect(await d.push(flood("NEW", 0, "Note that a flash flood emergency remains in place for Mitchell County.")[0])).toEqual([expect.stringMatching(/^!Flash Flood Emergency: Home/)]);
    d.at(30);
    // By its tag alone: whatever the words were, or will be.
    expect(await d.push(flood("CON", 30, "Catastrophic flooding is under way.", { flashFloodDamageThreat: ["CATASTROPHIC"] })[0])).toEqual([expect.stringMatching(/^!Flash Flood Emergency: Home/)]);
    expect(d.screen()).toHaveLength(1);
    d.at(60);
    expect(flood("CON", 60, "The flash flood emergency goes on.")).toEqual([]);
    expect(flood("CON", 61, "This is a FLASH FLOOD EMERGENCY for Norman.", { flashFloodDamageThreat: ["CATASTROPHIC"] })).toEqual([]);
  });

  it("another end silently in its place, and never that it's over", async () => {
    const d = device();
    await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]);
    d.at(20);
    expect(await d.push(d.from([warning("EXT", 20, 75, AROUND)])[0])).toEqual(["Tornado Warning: Home | Take cover now. Until 5:15 PM. For Cleveland County"]);
    expect(d.screen()).toHaveLength(1);
    d.at(40);
    expect(d.from([warning("CAN", 40, 75, AROUND)])).toEqual([]);
  });

  it("the same as before when the outline has moved on: it can come back, and nobody would hear of that", async () => {
    const d = device();
    await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]);
    d.at(10);
    const smaller: Box = [-97.6, 35.25, -97.3, 35.4];
    expect(d.from([warning("CON", 10, 45, smaller)])).toEqual([]);
    const [longer] = d.from([warning("EXT", 11, 75, smaller)]);
    expect(await d.push(longer)).toEqual(["Tornado Warning: Home | Take cover now. Until 4:45 PM. For Cleveland County"]);
    expect(d.screen()).toHaveLength(1);
  });

  it("nothing twice of one without a number, whichever id its updates name", async () => {
    const d = device();
    const plain = (sent: number, ends: number, id: string, refs: string[]) => {
      const f = warning("NEW", sent, ends, AROUND, "Severe Thunderstorm Warning");
      f.properties = { ...f.properties, id, parameters: {}, references: refs.map((identifier) => ({ identifier })) } as typeof f.properties;
      return f;
    };
    expect((await d.push(d.from([plain(0, 45, "a", [])])[0]))[0]).toMatch(/^!Severe Thunderstorm Warning: Home/);
    for (const [n, id, refs] of [[1, "b", ["a"]], [2, "c", ["b"]], [3, "d", ["c", "b"]]] as const) {
      d.at(n * 5);
      const [text] = d.from([plain(n * 5, 45 + n * 10, id, [...refs])]);
      expect((await d.push(text))[0], id).toMatch(/^Severe Thunderstorm Warning: Home/);
      expect(d.screen(), id).toHaveLength(1);
    }
  });

  it("only that it's close, when it is only close, and then what becomes of it", async () => {
    const d = device();
    const near = "Severe Thunderstorm Warning near Home | Home isn't in it. Its edge is about 2 miles away. Storms can change course, so keep an eye on the radar.";
    const storm = (action: string, sent: number, box: Box) => warning(action, sent, 45, box, "Severe Thunderstorm Warning", "SV.W.0051");
    expect(await d.push(d.from([storm("NEW", 0, NORTH)])[0])).toEqual([near]);
    expect(d.kept.told).toEqual({ ends: {}, levels: {} });
    // It grows: news for this place, with a sound, and the first one is gone.
    d.at(5);
    expect((await d.push(d.from([storm("CON", 5, AROUND)])[0]))[0]).toMatch(/^!Severe Thunderstorm Warning: Home/);
    expect(d.screen()).toHaveLength(1);
  });

  it("a tornado warning within two miles with a sound, once", async () => {
    const said = /^Tornado Warning near Home \| Home isn't in it\. Its edge is about 2 miles away\. Storms can change course: keep an eye on it, and be ready to take shelter\.$/;
    const d = device();
    const [first] = await d.push(d.from([warning("NEW", 0, 45, NORTH)])[0]);
    expect([first![0], first!.slice(1)]).toEqual(["!", expect.stringMatching(said)]);
    d.at(20);
    expect((await d.push(d.from([warning("EXT", 20, 75, NORTH)])[0]))[0]).toMatch(said);
    // Farther away, or of a kind that's switched off: without.
    expect((await device().push(device().from([warning("NEW", 0, 45, [-97.6, 35.28, -97.3, 35.5])])[0]))[0]).toMatch(/^Tornado Warning near Home .*about 4 miles/);
    const off = device({ ...CONFIG, settings: { ...CONFIG.settings, categories: { tornado: false } } });
    expect((await off.push(off.from([warning("NEW", 0, 45, NORTH)])[0]))[0]).toMatch(/^Tornado/);
  });

  it("the advice for both when a flash flood warning joins a tornado warning, on both", async () => {
    const d = device();
    await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]);
    const said = await d.push(d.from([warning("NEW", 1, 180, AROUND, "Flash Flood Warning", "FF.W.0007")])[0]);
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^Tornado Warning: Home .*Lowest floor that stays dry.*Flash Flood Warning also in effect\./);
    expect(said[1]).toMatch(/^!Flash Flood Warning: Home .*Tornado Warning also in effect/);
    expect(d.screen()).toHaveLength(2);
  });

  it("a correction with a sound where the warning itself never came", async () => {
    const d = device();
    d.from([warning("NEW", 0, 45, AROUND)]);
    d.at(20);
    expect((await d.push(d.from([warning("EXT", 20, 75, AROUND)])[0]))[0]).toMatch(/^!Tornado Warning: Home \| Take cover now\. Until 5:15/);
  });

  it("what the newest message said when an older one comes after it", async () => {
    const d = device();
    const [first] = d.from([warning("NEW", 0, 45, AROUND)]);
    d.at(20);
    const [later] = d.from([warning("EXT", 20, 75, AROUND)]);
    await d.push(later);
    expect((await d.push(first))[0]).toMatch(/^Tornado Warning: Home \| Take cover now\. Until 5:15/);
  });

  it("only what still goes on when the message waited for the device", async () => {
    const d = device();
    const f = warning("NEW", 0, 45, AROUND);
    const [text] = d.from([f]);
    d.at(20);
    d.io.alertsAt = async () => [];
    expect(await d.push(text)).toEqual(["Came late: Tornado Warning for Home | It isn't on the National Weather Service's list right now. Open Storm Central to see what is on."]);
    d.io.alertsAt = async () => [normalizeAlert(f as Parameters<typeof normalizeAlert>[0])] as WeatherAlert[];
    expect((await d.push(text))[0]).toMatch(/^!Tornado Warning: Home/);
    // Without an answer it's shown as it came, and after its end not as a warning.
    const e = device();
    e.at(20);
    expect((await e.push(text))[0]).toMatch(/^!Tornado Warning: Home/);
    const over = "Came late: Tornado Warning for Home | It was in effect until 4:45 PM. Open Storm Central to see what is on now.";
    for (const listed of [null, []]) {
      const late = device();
      late.io.alertsAt = async () => listed;
      late.at(50);
      expect(await late.push(text)).toEqual([over]);
      expect(late.kept.told).toEqual({ ends: {}, levels: {} });
    }
    const es = device({ ...CONFIG, lang: "es" });
    es.at(50);
    expect(await es.push(text)).toEqual(["Llegó tarde: Aviso de tornado para Home | Estuvo vigente hasta las 4:45 p. m. Abre Storm Central para ver qué está vigente ahora."]);
    // By Home's clock, on a device that shows another.
    process.env.TZ = "America/New_York";
    try {
      for (const [cfg, says] of [[CONFIG, over.replace("4:45 PM", "4:45 PM CDT")], [{ ...CONFIG, lang: "es" as const }, "Llegó tarde: Aviso de tornado para Home | Estuvo vigente hasta las 4:45 p. m. CDT. Abre Storm Central para ver qué está vigente ahora."]] as const) {
        const away = device(cfg);
        away.at(50);
        expect(await away.push(text)).toEqual([says]);
      }
    } finally {
      process.env.TZ = "America/Chicago";
    }
  });

  it("a late one that is still on the weather service's list, also with a clock that's fast", async () => {
    for (const minutes of [0, 120]) {
      const d = device();
      const f = warning("NEW", 0, 45, AROUND);
      const [text] = d.from([f]);
      d.at(20);
      d.clock(minutes);
      // As it comes from the weather service, read as the worker does.
      d.io.alertsAt = async (_p, now) => listedIn({ features: [f] as unknown as Parameters<typeof listedIn>[0]["features"] }, now);
      expect((await d.push(text))[0], `${minutes} minutes`).toMatch(/^!Tornado Warning: Home/);
    }
  });

  it("a warning that goes on, whatever the device's clock says", async () => {
    for (const minutes of [-600, -30, 30, 120, 6000]) {
      const d = device();
      d.clock(minutes);
      expect((await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]))[0], `${minutes} minutes`).toMatch(/^!Tornado Warning: Home/);
    }
    // Also when nobody can tell it the time.
    for (const minutes of [-600, -30, 30, 120, 6000]) {
      const d = device();
      d.clock(minutes, false);
      expect((await d.push(d.from([warning("NEW", 0, 45, AROUND)])[0]))[0], `${minutes} minutes`).toMatch(/^!Tornado Warning: Home/);
    }
  });

  it("by zones, and as for the place when its zones can't be asked for", async () => {
    const winter = { v: 1, t: "warn", k: "2026.KOUN.WS.W.0003", i: "w", e: "Winter Storm Warning", s: NOW / 1000, x: NOW / 1000 + 36_000, u: -300, d: 0, f: 0, h: "Snow", z: ["OKZ025"], at: NOW };
    const d = device();
    d.kept.zonesAt = NOW;
    d.kept.zones = { [zoneKey(HOME)]: ["OKZ025", "OKC027"] };
    expect((await d.push(JSON.stringify(winter)))[0]).toMatch(/^!Winter Storm Warning: Home/);
    d.kept.zones = { [zoneKey(HOME)]: ["OKZ026", "OKC027"] };
    expect(await d.push(JSON.stringify({ ...winter, k: "2026.KOUN.WS.W.0004", i: "x" }))).toEqual(["Winter Storm Warning near Home | This part of it is for a county or zone next door to Home. Storms can change course, so keep an eye on the radar."]);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    const e = device();
    expect((await e.push(JSON.stringify(winter)))[0]).toMatch(/^!Winter Storm Warning: Home/);
    // Across the border the NWS has no zones: a warning next door isn't that place's. Any other 404 says nothing.
    const answers = (type: string) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ type }), { status: 404 }));
    answers("https://api.weather.gov/problems/InvalidPoint");
    const windsor = device();
    const said = async (more: object = {}) => (await windsor.push(JSON.stringify({ ...winter, ...more })))[0];
    // Said once it may be a mistake: as for the place, like without an answer.
    expect(await said()).toMatch(/^!Winter Storm Warning: Home/);
    windsor.at(60);
    expect(await said({ k: "2026.KOUN.WS.W.0004", i: "x" })).toMatch(/^!Winter Storm Warning: Home/);
    windsor.at(200);
    expect(await said({ k: "2026.KOUN.WS.W.0005", i: "y" })).toMatch(/^!?Winter Storm Warning near Home/);
    // It holds for a day while the National Weather Service can't be asked.
    const asked = vi.fn(async () => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", asked);
    expect(await zonesFor([HOME], windsor.io.store, NOW + 26 * 60 * MINUTE)).toEqual({ [zoneKey(HOME)]: [] });
    expect(asked).toHaveBeenCalledOnce();
    // After that it holds no longer by itself.
    expect(await zonesFor([HOME], windsor.io.store, NOW + 28 * 60 * MINUTE)).toEqual({});
    const real = { properties: { forecastZone: "https://api.weather.gov/zones/forecast/OKZ025", county: "https://api.weather.gov/zones/county/OKC027" } };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(real)));
    expect(await zonesFor([HOME], windsor.io.store, NOW + 28 * 60 * MINUTE)).toEqual({ [zoneKey(HOME)]: ["OKZ025", "OKC027"] });
    // One right answer between, and it begins anew. Zones that are known stay until then.
    expect(windsor.kept.noZones).toEqual({});
    answers("https://api.weather.gov/problems/InvalidPoint");
    const later = NOW + 40 * 24 * 60 * MINUTE;
    const known = { [zoneKey(HOME)]: ["OKZ025", "OKC027"] };
    expect(await zonesFor([HOME], windsor.io.store, later)).toEqual(known);
    // Another mistake a month later is another one; the same again hours later isn't, and the next right answer ends it at once.
    const month = later + 31 * 24 * 60 * MINUTE;
    expect(await zonesFor([HOME], windsor.io.store, month)).toEqual(known);
    expect(await zonesFor([HOME], windsor.io.store, month + 200 * MINUTE)).toEqual({ [zoneKey(HOME)]: [] });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(real)));
    expect(await zonesFor([HOME], windsor.io.store, month + 210 * MINUTE)).toEqual(known);
    answers("https://api.weather.gov/problems/NotFound");
    expect((await device().push(JSON.stringify(winter)))[0]).toMatch(/^!Winter Storm Warning: Home/);
    vi.unstubAllGlobals();
  });

  it("something, whatever comes and whatever is missing", async () => {
    const good = device().from([warning("NEW", 0, 45, AROUND)])[0]!;
    const broken: Store = { get: async () => Promise.reject(new Error("no storage")), set: async () => Promise.reject(new Error("no storage")) };
    for (const text of [undefined, "", "{", "null", '{"v":9}', good]) {
      for (const d of [device(), device(undefined), device({ ...CONFIG, places: [] })]) expect((await d.push(text)).length).toBeGreaterThan(0);
      const { notes } = await notesFor(text, { ...device().io, store: broken });
      expect(notes).toHaveLength(1);
      expect(notes[0]!.title).toMatch(/near one of your places$/);
    }
    for (const o of [{ g: [[1, 2]] }, { g: "x" }, { s: null }, { x: "soon" }, { k: 5 }, { f: "a" }]) expect((await device().push(JSON.stringify({ ...JSON.parse(good), ...o }))).length).toBeGreaterThan(0);
  });

  it("a test and a sign of life", async () => {
    const d = device();
    d.kept.state = { on: true, token: "t", registeredAt: NOW - 45 * 86_400_000 };
    d.at(1);
    expect(await d.push(JSON.stringify({ v: 1, t: "test", at: NOW }))).toEqual(["!Storm Central: test | This is only a test. Warnings from our server can reach this device."]);
    expect(d.kept.state.test).toEqual({ at: NOW, took: MINUTE });
    expect(await d.push(JSON.stringify({ v: 1, t: "check", at: NOW }))).toEqual(["Warnings are still on | Nothing is happening. This is only a check that this device can be reached. Before this, the last contact was on April 5. Warnings come for Home. Is that still right? Open Alerts in the settings to change it."]);
  });

  it("all of it in Spanish", async () => {
    const d = device({ ...CONFIG, lang: "es", units: { ...CONFIG.units, distance: "km" } });
    expect(await d.push(d.from([warning("NEW", 0, 45, NORTH)])[0])).toEqual(["!Aviso de tornado cerca de Home | Home está fuera de la zona. El borde está a aproximadamente 3 kilómetros. Las tormentas pueden cambiar de rumbo: no la pierdas de vista y prepárate para refugiarte."]);
    expect((await device({ ...CONFIG, lang: "es" }).push(undefined))[0]).toBe("!Nueva alerta del tiempo cerca de uno de tus lugares | Abre Storm Central para ver si es para ti.");
  });
});

describe("a tornado warning that runs out beside a flash flood warning", () => {
  it("lets the flood say to go higher again, without a sound, with whatever comes next", async () => {
    const d = device();
    const flood = () => d.screen().find((n) => n.title.startsWith("Flash Flood"))!;
    for (const text of d.from([warning("NEW", 0, 45, AROUND), warning("NEW", 0, 240, AROUND, "Flash Flood Warning", "FF.W.0009")])) await d.push(text);
    expect(flood().body).toMatch(/^Shelter on the lowest floor that stays dry\. .*Tornado Warning also in effect\./);
    // No message says that it ran out. The next is about a storm close by.
    d.at(60);
    const said = await d.push(d.from([warning("NEW", 60, 90, NORTH, "Severe Thunderstorm Warning", "SV.W.0100")])[0]);
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^Flash Flood Warning: Home \| Move to higher ground now\. Until 8 PM\./);
    expect(said[1]).toMatch(/^Severe Thunderstorm Warning near Home/);
    expect(flood()).toMatchObject({ silent: true, body: expect.not.stringContaining("Tornado") });
    // Once is enough.
    d.at(61);
    expect(await d.push(d.from([warning("NEW", 61, 90, NORTH, "Severe Thunderstorm Warning", "SV.W.0101")])[0])).toHaveLength(1);
  });
});

describe("a storm surge that rises", () => {
  const HOUR = 60 * MINUTE;
  const surge = (hours: number, feet: number, more = "\n  - ACT: Leave immediately if evacuation orders are given\n    for your area."): NwsMessage => ({
    geometry: null,
    properties: {
      id: `m${++made}`, event: "Storm Surge Warning", messageType: "Alert", sent: new Date(NOW + hours * HOUR).toISOString(), effective: new Date(NOW + hours * HOUR).toISOString(), expires: new Date(NOW + (hours + 8) * HOUR).toISOString(), ends: null, headline: "Storm Surge Warning issued May 20",
      description: `* STORM SURGE\n  - Peak Storm Surge Inundation: The potential for 4-${feet} feet above ground somewhere within surge prone areas${more}`,
      affectedZones: ["https://api.weather.gov/zones/forecast/OKZ025"],
      parameters: { VTEC: ["/O.CON.KOUN.SS.W.1009.000000T0000Z-000000T0000Z/"] },
    } as unknown as NwsMessage["properties"],
  });
  const zoned = () => {
    const d = device();
    Object.assign(d.kept, { zonesAt: NOW, zones: { [zoneKey(HOME)]: ["OKZ025", "OKC027"] } });
    return d;
  };

  it("is sent and sounds again when the water is much higher, and says to stay inside once the bulletin does", async () => {
    const d = zoned();
    const said = (what: string, feet: number) => `!Storm Surge Warning: Home | ${what} Water 4 to ${feet} feet above ground possible near the coast. Until further notice.`;
    const look = async (hours: number, feet: number, more?: string) => {
      d.at(hours * 60);
      const out: string[] = [];
      // It takes some seconds to get there.
      for (const text of d.from([surge(hours, feet, more)])) {
        d.at(hours * 60 + 1);
        out.push(...(await d.push(text)));
      }
      return out;
    };
    expect(await look(0, 8)).toEqual([said("Leave now if you are told to.", 8)]);
    // In between browsers get each new bulletin without a sound.
    const quiet = (feet: number) => said("Leave now if you are told to.", feet).slice(1);
    expect(await look(3, 12)).toEqual([quiet(12)]);
    expect(await look(5, 12)).toEqual([quiet(12)]);
    expect(await look(7, 12)).toEqual([said("Leave now if you are told to.", 12)]);
    expect(await look(14, 11)).toEqual([quiet(11)]);
    expect(await look(20, 18, "\n  - ACT: Remain sheltered in a safe location. Do not venture outside.")).toEqual([said("Shelter inside, away from windows and water.", 18)]);
    expect(d.screen()).toHaveLength(1);
  });

  it("goes only to the zones where it's news", () => {
    const told: ToldAreas = {};
    const zone = (code: string) => `https://api.weather.gov/zones/forecast/${code}`;
    const sent = (hours: number, feet: number, codes: string[]) => {
      const f = surge(hours, feet);
      f.properties.affectedZones = codes.map(zone);
      const news = noteNews(told, readMessage(f, NOW + hours * HOUR), NOW + hours * HOUR);
      return news && [news.why, ...news.codes!];
    };
    expect(sent(0, 5, ["OKZ025"])).toEqual(["new", "forecast/OKZ025"]);
    expect(sent(4, 9, ["OKZ025", "OKZ026"])).toEqual(["wider", "forecast/OKZ026"]);
    expect(sent(8, 9, ["OKZ025", "OKZ026"])).toEqual(["worse", "forecast/OKZ025"]);
    expect(sent(16, 9, ["OKZ025", "OKZ026"])).toBeNull();
    // From before the server kept the heights: from here on.
    for (const part of told["2026.KOUN.SS.W.1009"]!.parts) delete part.rang;
    expect(sent(24, 12, ["OKZ025", "OKZ026"])).toBeNull();
    expect(sent(25, 15, ["OKZ025", "OKZ026"])).toEqual(["worse", "forecast/OKZ025", "forecast/OKZ026"]);
  });
});

describe("what our server is told", () => {
  const sub = { endpoint: "https://web.push.apple.com/x", keys: { p256dh: "p", auth: "a" } };
  it("is squares and kinds, and nothing of the place", () => {
    const body = registrationOf({ ...CONFIG, settings: { ...CONFIG.settings, categories: { heat: false } }, places: [HOME, WORK] }, sub)!;
    expect(JSON.parse(body)).toEqual({ endpoint: sub.endpoint, p256dh: "p", auth: "a", squares: ["140:-390:21"], kinds: 511 - 32, level: 1 });
    expect(body).not.toMatch(/Home|Work|35\.2|97\.4/);
  });
  it("is nothing without a place", () => expect(registrationOf({ ...CONFIG, places: [] }, sub)).toBeNull());
});
