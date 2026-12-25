import { describe, expect, it, vi } from "vitest";
import { checkWarnings, type EngineIO } from "../alerting/engine";
import "../i18n/all";
import { normalizeAlert } from "../alerts";
import { dangerLevel, eventOf } from "../alerting/told";
import type { WatchConfig } from "../alerting/types";
import type { WeatherAlert } from "../api/types";
import { inForce, noteChanges, noteNews, packNews, readMessage, type NwsMessage, type StillOn, type ToldAreas } from "../server/push/news";
import list from "../server/push/testing/for-phones.json";
import { covers, kmToEdge, readPush } from "./message";
import { registrationOf } from "./registration";
import type { Kept, PushConfig, Store } from "./store";
import { listedIn, notesFor, type Note, type TellIO } from "./tell";
import { shareTold } from "./told-here";
import { zoneKey } from "./zones";

/** The device's time zone, wherever the tests run. */
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

const NOW = Date.parse("2026-05-20T21:00:00Z");
const MINUTE = 60_000;
const HOME = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
const WORK = { id: "work", name: "Work", lat: 35.23, lon: -97.41 };
const CONFIG: PushConfig = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [HOME], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" };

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

describe("push probe", () => {
  const settings = { ...CONFIG.settings, watchCurrent: true };
  const says = (d: ReturnType<typeof device>) => d.screen().map((n) => `${n.silent ? "" : "!"}${n.title} | ${n.body}`);
  it("saved into another cell, then extended by push", async () => {
    const at = { id: "current", name: "Norman", lat: 35.22252, lon: -97.4392 };
    const d = device({ ...CONFIG, settings, places: [at] });
    await d.push(d.from([warning("NEW", 0, 45, AROUND, "Flash Flood Warning", "FF.W.0062")])[0]);
    d.kept.config = { ...CONFIG, settings, places: [at, { id: "home", name: "Home", lat: 35.2225, lon: -97.4392 }] };
    d.at(20);
    const texts = d.from([warning("EXT", 20, 240, AROUND, "Flash Flood Warning", "FF.W.0062")]);
    for (const x of texts) console.log("P pushed", await d.push(x));
    console.log("P screen", says(d), d.kept.spots);
  });
  it("told 1.1 km from home, over the county line; extended to the home county", async () => {
    const S = { id: "current", name: "Norman", lat: 35.2201, lon: -97.4470 };
    const H = { id: "home", name: "Home", lat: 35.2201, lon: -97.4351 };
    const d = device({ ...CONFIG, settings, places: [S, H] });
    await d.push(d.from([warning("NEW", 0, 600, [-97.6, 35.1, -97.44, 35.4], "High Wind Warning", "HW.W.0003")])[0]);
    console.log("Q told", says(d));
    d.kept.config = { ...CONFIG, settings, places: [{ ...S, lat: H.lat, lon: H.lon }, H] };
    d.at(60);
    for (const x of d.from([warning("EXA", 60, 600, AROUND, "High Wind Warning", "HW.W.0003")])) console.log("Q pushed", await d.push(x));
    console.log("Q screen", says(d));
  });
});
