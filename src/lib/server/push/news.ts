/**
 * What the watcher tells phones about: the rules of the phone itself (lib/alerting/told.ts), for areas in place of
 * places. An event is told once wherever it reaches, again where it gets more dangerous, and where it grows. Ended,
 * replaced and extended ones wake nobody.
 */
import "../../civil-orders-known";
import { damFails, floodSays } from "../../alerting/flood-cause";
import { detailOf, floodLine, milderIn, nearIn } from "../../alerting/said";
import { tellsIn } from "../../hurricane-says";
import { FLASH_FLOOD } from "../../alerting/dam-again";
import { feetIn, isMuchHigher } from "../../alerting/surge-again";
import { asAlert, readable, type RawAlertFeature } from "../../alerts";
import { alertCategory, alertMatchesLevel } from "../../alerting/engine";
import { dangerLevel, endOf, eventOf, floodLevel, isOver, KEEP_MS, NAMED_ONLY } from "../../alerting/told";
import { ALERT_CATEGORIES } from "../../alerting/types";
import { HOLD_MS, openEnded } from "../../alerting/told";
import type { WeatherAlert } from "../../api/types";
import { cutTo, grownIn, ringsOf, smallGrownIn, smallSquaresOf, type Rings } from "./squares";

/** A message as api.weather.gov sends it, with the fields only this uses. */
export type NwsMessage = RawAlertFeature & { properties: { affectedZones?: string[]; replacedBy?: string } };

export interface Message {
  a: WeatherAlert;
  /** What it says, on one line and in capitals. */
  text: string;
  /** As on the phone (alerting/said.ts): the bulletin's headline, or what it says is coming where that only repeats the name. */
  headline: string;
  /** Its shape, or without one the zones and counties it is for: "forecast/SCZ027", "county/SCC063", "fire/SCZ027". */
  rings: Rings | null;
  codes: string[];
  /** Cancels, ends or has been replaced by another. */
  over: boolean;
  /** The emergencies it is by its words only (onlyNamed). */
  named: number;
}

export function readMessage(raw: NwsMessage, now: number): Message {
  const f = readable(raw);
  if (!f) throw new Error("nothing says what it is");
  const p = f.properties;
  const a = asAlert(f);
  return {
    a,
    text: a.description.toUpperCase().replace(/\s+/g, " "),
    headline: detailOf(a),
    rings: a.geometry && ringsOf(a.geometry),
    codes: (p.affectedZones ?? []).map((url) => url.split("/zones/")[1] ?? "").filter((code) => /^\w+\/[A-Z]{3}\d{3}$/.test(code)),
    over: p.messageType === "Cancel" || !!p.replacedBy || isOver(a, now),
    named: onlyNamed(a),
  };
}

/** The emergencies it is by its words only, as the first two bits of FLAGS (emergencyIn in lib/alerts.ts). */
const onlyNamed = (a: WeatherAlert) => ["TORNADO EMERGENCY", "FLASH FLOOD EMERGENCY"].reduce((bits, tag, i) => (a.onlyNamed?.includes(tag) ? bits | (1 << i) : bits), 0);

const sentAt = (m: Message) => Date.parse(m.a.sent);

/**
 * The messages that count at the moment. After a gap several about one event come at once, and only those of storms say
 * that they've been replaced: a later one takes over the whole shape, or the zones it names.
 */
export function inForce(messages: readonly Message[]): Message[] {
  const naming = new Map<string, Message[]>();
  const about = (key: string, m: Message) => naming.set(key, [...(naming.get(key) ?? []), m]);
  const event = (m: Message) => eventOf(m.a, () => undefined);
  for (const m of messages) for (const key of new Set([event(m), ...(m.a.references ?? [])])) about(key, m);
  return messages.flatMap((m) => {
    if (m.over) return [];
    const later = [...(naming.get(event(m)) ?? []).filter((l) => sentAt(l) > sentAt(m)), ...(naming.get(m.a.id) ?? []).filter((l) => l !== m)];
    if (!later.length) return [m];
    const codes = m.codes.filter((code) => !later.some((l) => l.codes.includes(code)));
    return m.rings || !codes.length ? [] : [{ ...m, codes }];
  });
}

/** Where an event was told about, and how dangerous it was then. */
interface Part {
  level: number;
  rings?: Rings;
  codes?: string[];
  /** Of a storm surge: how many feet at most, and when it was sent (surge-again.ts). */
  rang?: [feet: number, at: number];
  /** Of a flash flood: whether a dam or a levee was failing by then (dam-again.ts). */
  dam?: boolean;
}
/** What was told about, by event (told.ts), and when that ends. */
export type ToldAreas = Record<string, { ends: number; parts: Part[] }>;

export interface News {
  m: Message;
  event: string;
  level: number;
  /** When this message says it ends. */
  ends: number;
  why: "new" | "worse" | "wider";
  /** Where it is news: these squares, or everywhere in these zones and counties. */
  squares?: string[];
  /** The same in small squares, for browsers. Only when asked for. */
  small?: string[];
  codes?: string[];
}

/** Phones note it when they show it, a moment later than this: six hours on, theirs aren't over yet. */
const SHOWN_MS = 10 * 60_000;

/** The zones where the water told of is much higher now than when it was last sent there. */
function risenIn(m: Message, there: readonly Part[], now: number): string[] {
  const feet = feetIn(m.a);
  if (!feet) return [];
  // Sent before this was noted: from here on.
  for (const p of there) p.rang ??= [feet, 0];
  return m.codes.filter((c) => {
    const rang = there.filter((p) => p.codes?.includes(c)).map((p) => p.rang!);
    return rang.length && isMuchHigher(feet, [Math.max(...rang.map((r) => r[0])), Math.max(...rang.map((r) => r[1]))], now - SHOWN_MS);
  });
}

/** Notes this message, and says where it's news: null when nowhere. The end known is brought up to date either way. */
export function noteNews(told: ToldAreas, m: Message, now: number, browsers = false): News | null {
  const event = eventOf(m.a, (name) => told[name]?.ends);
  const known = [event, m.a.id, ...(m.a.references ?? [])].flatMap((name) => told[name] ?? []);
  const level = dangerLevel(m.a);
  const ends = endOf(m.a, now);
  const parts = [...new Set(known.flatMap((k) => k.parts))];
  const dam = m.a.event === FLASH_FLOOD && damFails(floodLine(m.a));
  // Sent before this was noted: from here on.
  if (m.a.event === FLASH_FLOOD) for (const p of parts) p.dam ??= dam;
  const there = parts.filter((p) => p.level >= level && (!dam || p.dam));
  const risen = risenIn(m, there, now);
  told[event] = { ends: Math.max(ends, ...known.map((k) => k.ends)), parts };

  const before = there.flatMap((p) => (p.rings ? [p.rings] : []));
  const area: Pick<News, "squares" | "small" | "codes"> = m.rings ? { squares: [...grownIn(m.rings, before)], ...(browsers && { small: [...smallGrownIn(m.rings, before)] }) } : { codes: m.codes.filter((c) => risen.includes(c) || !there.some((p) => p.codes?.includes(c))) };
  if (!(area.squares ?? area.codes)!.length) return null;
  parts.push(m.rings ? { level, rings: m.rings, ...(m.a.event === FLASH_FLOOD && { dam }) } : { level, codes: area.codes, ...(m.a.event === FLASH_FLOOD && { dam }), ...(m.a.event === "Storm Surge Warning" && { rang: [feetIn(m.a), now] as [number, number] }) });
  return { m, event, level, ends, why: !known.length ? "new" : risen.length ? "worse" : there.length ? "wider" : "worse", ...area };
}

/** Drops what ended long enough ago. */
export function forgetEnded(told: ToldAreas, now: number) {
  for (const [event, { ends }] of Object.entries(told)) if (ends + KEEP_MS < now) delete told[event];
}

/** A phone's choice of kinds, one bit each: tornado 1, severe thunderstorm 2, flood 4… in the settings' order. */
export const kindBit = (event: string) => 1 << ALERT_CATEGORIES.findIndex((c) => c.id === alertCategory(event));
export const ALL_KINDS = 2 ** ALERT_CATEGORIES.length - 1;

/** The most a message may weigh: push services take 4,096 bytes, and the encryption needs 103 of them. */
const MAX_BYTES = 3_900;

/** What a warning says of its danger, one bit each. The phone names these in its notification. */
const FLAGS: ((m: Message) => boolean)[] = [
  ({ a }) => a.tags.includes("TORNADO EMERGENCY"),
  ({ a }) => a.tags.includes("FLASH FLOOD EMERGENCY"),
  ({ a, text }) => a.tags.includes("PDS") || text.includes("PARTICULARLY DANGEROUS SITUATION"),
  ({ a }) => openEnded(a),
  ({ a }) => a.tags.includes("OBSERVED"),
  ({ a }) => a.tags.includes("TORNADO POSSIBLE"),
  ({ a }) => a.tags.includes("CONSIDERABLE"),
  ({ a }) => a.tags.includes("DESTRUCTIVE"),
  ({ a }) => floodLevel(a) === 1,
  ({ a }) => floodLevel(a) === 2,
];

/** "2026.KTAE.FF.W.0062" (told.ts) */
const NUMBERED = /^\d{4}\.[A-Z]{4}\./;

/** "...T18:45:00-06:00" → -360; undefined for a time in UTC, or without a zone. */
function minutesFromUtc(iso: string | null | undefined): number | undefined {
  const [, sign, h, m] = /([+-])(\d\d):?(\d\d)$/.exec(iso ?? "") ?? [];
  return sign ? (Number(h) * 60 + Number(m)) * (sign === "-" ? -1 : 1) : undefined;
}

/** What a flood warning's notification is made from; "" for any other, and where it's too long. */
function bulletinLines(a: WeatherAlert): string {
  if (a.event !== "Flood Warning") return "";
  const text = a.description.replace(/\s+/g, " ");
  const lines = [/\* WHAT\.\.\..*?(?= \* |$)/, /\* WHERE\.\.\..*?(?= \* |$)/, /- Forecast\.\.\..*?(?= - [A-Z]| \* |$)/].map((re) => re.exec(text)?.[0].trim() ?? "");
  return lines[0] && lines[0].length <= 300 ? lines.filter((l) => l && l.length <= 300).join(" ") : "";
}

/** "HAZARD...Life threatening flash flooding from a levee failure.", where the headline that goes to the phone has another line or isn't whole: Spanish says from it where the water comes from. */
function hiddenLine(a: WeatherAlert, headline: string): string {
  if (!/flood/i.test(a.event)) return "";
  const says = (text: string) => floodSays(text, a.event, false, "en");
  return says(floodLine(a)) === says(headline) ? "" : `HAZARD...${floodLine(a, false).replace("\n", " ")}`;
}

/**
 * What goes to a phone, before encryption. Short names, since it all has to fit into one message:
 *
 * v 1 · t "warn" · k event · i message id · r earlier messages, where the event has no number · e kind, in English ·
 * s, o, x when it was sent, begins and ends (seconds) · u the place's time at its end, in minutes from UTC, and w at its
 * start where that differs · d danger 0-3 in halves (dangerLevel in told.ts) · f what makes it that, see FLAGS ·
 * b a flood's own lines: what, where, and the forecast (lib/rivers.ts), as far as they are short ·
 * m which of its emergencies are by its words only, as in f: a declared one is news after it (n, which it was, kept older
 * phones from ringing at night) · h headline · g rings [lat, lon, lat, lon…], inside being inside an odd number of them, or else z zones and counties,
 * l another line of the bulletin (alerting/said.ts), as far as it fits: where a tornado will be when, or that this takes the place of a worse one, or what a flood's own line says that the headline doesn't, or what a civil emergency message orders · q what a hurricane's bulletin tells people to do (lib/hurricane-says) · y fire weather zones · at when we sent it (ms)
 *
 * One too long for that comes without its area and with p 1: the phone looks for itself.
 *
 * Only browsers get c 1: it goes on, but it ends at another time than was said.
 */
export function packNews({ m, event, level, ends }: Pick<News, "m" | "event" | "level" | "ends">, at: number, change = false): string {
  const { a, headline, rings, codes } = m;
  const seconds = (iso: string) => Math.round(Date.parse(iso) / 1000);
  const [zone, before] = [minutesFromUtc(a.ends ?? a.expires), minutesFromUtc(a.onset)];
  const about = {
    v: 1,
    t: "warn",
    k: event,
    i: a.id,
    // Of one without a number, an update may go by its first message's id.
    ...(!NUMBERED.test(event) && a.references && { r: [...new Set([...a.references.slice(-5), event])].filter((r) => r !== a.id) }),
    e: a.event,
    s: seconds(a.sent) || Math.round(at / 1000),
    ...(a.onset && { o: seconds(a.onset) }),
    // Without an end, when the message runs out: older phones say that, and to them it would be over without one.
    x: Math.round((openEnded(a) ? Math.max(ends - HOLD_MS, at + 3_600_000) : ends) / 1000),
    ...(zone != null && { u: zone }),
    ...(before != null && before !== zone && { w: before }),
    // Phones check this against what they make of the rest, and older ones know no NAMED_ONLY. Newer ones have it from m.
    // Nor do older ones know orders in civil emergency messages: those say 0, and newer phones read them from l.
    d: a.order ? 0 : level === NAMED_ONLY ? 3 : level,
    f: FLAGS.reduce((f, says, i) => f | (says(m) ? 1 << i : 0), 0),
    ...(m.named && { m: m.named }),
    ...(change && { c: 1 }),
    ...(tellsIn(a) && { q: tellsIn(a) }),
    ...(bulletinLines(a) && { b: bulletinLines(a) }),
    h: headline.length > 160 ? `${headline.slice(0, 157)}…` : headline,
    at,
  };
  const zones = codes.filter((c) => !c.startsWith("fire/")).map((c) => c.split("/")[1]);
  const fire = codes.filter((c) => c.startsWith("fire/")).map((c) => c.split("/")[1]);
  const short = (n = 0) => Math.round(n * 1000) / 1000;
  const area = rings ? { g: rings.map((ring) => ring.flatMap(([lon, lat]) => [short(lat), short(lon)])) } : { z: zones, ...(fire.length && { y: fire }) };
  const line = a.order?.says || nearIn(a.description) || milderIn(a) || (about.b ? "" : hiddenLine(a, about.h));
  const fits = (all: object) => ((json) => (Buffer.byteLength(json) <= MAX_BYTES ? json : null))(JSON.stringify(all));
  return (line && line.length <= 700 ? fits({ ...about, l: line, ...area }) : null) ?? fits({ ...about, ...area }) ?? JSON.stringify({ ...about, p: 1 });
}

/** Whether phones that want warnings only want this one. */
export const isWarning = (a: WeatherAlert) => alertMatchesLevel(a, "warnings");

/**
 * A warning told about that still goes on, as its last message has it. One without an outline can have several messages
 * at once, each for its own zones: so each zone has its own.
 */
type On = { event: string } & ({ ends: number; sent: number; rings: Rings } | { zones: Record<string, { ends: number; sent: number }> });
/** By event, as in ToldAreas; one without a number also by its later messages, which may only name the one before. */
export type StillOn = Record<string, On>;

/** For the notifications browsers may still be showing: a warning that isn't news ends at another time than they say. */
export interface Change {
  m: Message;
  event: string;
  level: number;
  ends: number;
  why: "changed";
  /** Where they may say so: these small squares, or everywhere in these zones and counties. */
  small: string[];
  codes: string[];
}

/** With less than this left, that it ends even sooner needn't be said. Every message has to be shown by a browser. */
const WORTH_MS = 10 * 60_000;

/**
 * What a batch of messages changes about warnings told about earlier, and what goes on from here. `news`: what the same
 * batch has to tell about anyway, which needs no correction there.
 *
 * That a warning is over is never said, nor that it has left a place: a cancellation of one part can be seen before the
 * message that goes on with the rest, and an outline can grow back. A notification that names its end is right until then.
 */
export function noteChanges(on: StillOn, messages: readonly Message[], news: readonly News[], told: ToldAreas, now: number): Change[] {
  const changes: Change[] = [];
  const moved = (ends: number, was: number) => Math.abs(ends - was) >= 60_000 && !(ends < was && was - now < WORTH_MS);
  const add = (m: Message, event: string, ends: number, where: { small?: string[]; codes?: string[] }) => {
    const known = news.filter((n) => n.event === event);
    const [squares, zones] = [new Set(known.flatMap((n) => n.small ?? [])), new Set(known.flatMap((n) => n.codes ?? []))];
    const left = { small: (where.small ?? []).filter((s) => !squares.has(s)), codes: (where.codes ?? []).filter((c) => !zones.has(c)) };
    if (left.small.length || left.codes.length) changes.push({ m, event, level: dangerLevel(m.a), ends, why: "changed", ...left });
  };
  for (const m of inForce(messages).sort((a, b) => sentAt(a) - sentAt(b))) {
    const was = [eventOf(m.a, (name) => told[name]?.ends), m.a.id, ...(m.a.references ?? [])].flatMap((name) => on[name] ?? [])[0];
    if (!was) continue;
    const { event } = was;
    const [ends, sent] = [endOf(m.a, now), sentAt(m)];
    if (m.rings && "rings" in was && sent > was.sent) {
      if (moved(ends, was.ends)) add(m, event, ends, { small: [...new Set([...smallSquaresOf(was.rings), ...smallSquaresOf(m.rings)])] });
      on[event] = { event, ends, sent, rings: m.rings };
    } else if (!m.rings && "zones" in was) {
      const newer = m.codes.filter((c) => was.zones[c] && sent > was.zones[c].sent);
      add(m, event, ends, { codes: newer.filter((c) => moved(ends, was.zones[c]!.ends)) });
      for (const c of newer) was.zones[c] = { ends, sent };
    }
    if (!NUMBERED.test(event)) on[m.a.id] = on[event]!;
  }
  for (const { m, event, ends, codes = [] } of news) {
    const was = on[event];
    const mine = { ends, sent: sentAt(m) };
    on[event] = m.rings ? { event, ...mine, rings: m.rings } : { event, zones: { ...(was && "zones" in was && was.zones), ...Object.fromEntries(codes.map((c) => [c, mine])) } };
  }
  for (const [event, o] of Object.entries(on)) if (Math.max(...("rings" in o ? [o.ends] : Object.values(o.zones).map((z) => z.ends))) < now) delete on[event];
  return changes;
}

/** A message whose area is too long to be sent whole: only what of it is in these big squares, and the zones that are there. */
export function cutNews(n: Pick<News, "m" | "event" | "level" | "ends">, at: number, squares: readonly string[], isThere: (code: string) => boolean, change = false): string {
  const { m } = n;
  return packNews({ ...n, m: { ...m, rings: m.rings && squares.flatMap((s) => cutTo(m.rings!, s)), codes: m.codes.filter(isThere) } }, at, change);
}
