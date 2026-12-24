/**
 * What the watcher tells phones about: the rules of the phone itself (lib/alerting/told.ts), for areas in place of
 * places. An event is told once wherever it reaches, again where it gets more dangerous, and where it grows. Ended,
 * replaced and extended ones wake nobody.
 */
import { normalizeAlert, type RawAlertFeature } from "../../alerts";
import { alertCategory, alertMatchesLevel } from "../../alerting/engine";
import { dangerLevel, endOf, eventOf, floodLevel, isOver, KEEP_MS } from "../../alerting/told";
import { ALERT_CATEGORIES } from "../../alerting/types";
import type { WeatherAlert } from "../../api/types";
import { cutTo, grownIn, ringsOf, smallGrownIn, smallLeftBy, smallSquaresOf, type Rings } from "./squares";

/** A message as api.weather.gov sends it, with the fields only this uses. */
export type NwsMessage = RawAlertFeature & { properties: { affectedZones?: string[]; replacedBy?: string } };

export interface Message {
  a: WeatherAlert;
  /** What it says, on one line and in capitals. */
  text: string;
  /** As on the phone: the NWS's sentence, else the places it names. */
  headline: string;
  /** Its shape, or without one the zones and counties it is for: "forecast/SCZ027", "county/SCC063", "fire/SCZ027". */
  rings: Rings | null;
  codes: string[];
  /** Cancels, ends or has been replaced by another. */
  over: boolean;
  /** The emergencies it only names (onlyNamed). */
  named: number;
}

export function readMessage(f: NwsMessage, now: number): Message {
  const p = f.properties;
  const a = normalizeAlert(f);
  const m: Message = {
    a,
    text: a.description.toUpperCase().replace(/\s+/g, " "),
    headline: (p.headline || p.areaDesc || "").replace(/\s+/g, " ").trim(),
    rings: a.geometry && ringsOf(a.geometry),
    codes: (p.affectedZones ?? []).map((url) => url.split("/zones/")[1] ?? "").filter((code) => /^\w+\/[A-Z]{3}\d{3}$/.test(code)),
    over: p.messageType === "Cancel" || !!p.replacedBy || isOver(a, now),
    named: 0,
  };
  return { ...m, named: onlyNamed(f, m) };
}

/**
 * The emergencies its text names that aren't its own, as the first two bits of FLAGS: "may be issued", or "remains in
 * effect for" another county. One of its own has the tag for it, or is announced: "...FLASH FLOOD EMERGENCY FOR ROSWELL...",
 * "This is a FLASH FLOOD EMERGENCY for". On Android `NightRules.emergency`.
 */
function onlyNamed(f: NwsMessage, { a, text }: Message): number {
  const more = f.properties.parameters ?? {};
  const headline = (more.NWSheadline?.[0] ?? "").toUpperCase();
  return (["TORNADO", "FLASH FLOOD"] as const).reduce((bits, kind, i) => {
    const announced = new RegExp(`\\bTHIS IS AN? ${kind} EMERGENCY\\b|(?:^\\W*|\\.\\.\\. ?)${kind} EMERGENCY FOR\\b(?![^.]*\\bCANCEL)`);
    const own = more[i ? "flashFloodDamageThreat" : "tornadoDamageThreat"]?.[0] === "CATASTROPHIC" || announced.test(text) || announced.test(headline);
    return a.tags.includes(`${kind} EMERGENCY`) && !own ? bits | (1 << i) : bits;
  }, 0);
}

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

/** Notes this message, and says where it's news: null when nowhere. The end known is brought up to date either way. */
export function noteNews(told: ToldAreas, m: Message, now: number, browsers = false): News | null {
  const event = eventOf(m.a, (name) => told[name]?.ends);
  const known = [event, m.a.id, ...(m.a.references ?? [])].flatMap((name) => told[name] ?? []);
  const level = dangerLevel(m.a);
  const ends = endOf(m.a, now);
  const parts = [...new Set(known.flatMap((k) => k.parts))];
  const there = parts.filter((p) => p.level >= level);
  told[event] = { ends: Math.max(ends, ...known.map((k) => k.ends)), parts };

  const before = there.flatMap((p) => (p.rings ? [p.rings] : []));
  const area: Pick<News, "squares" | "small" | "codes"> = m.rings ? { squares: [...grownIn(m.rings, before)], ...(browsers && { small: [...smallGrownIn(m.rings, before)] }) } : { codes: m.codes.filter((c) => !there.some((p) => p.codes?.includes(c))) };
  if (!(area.squares ?? area.codes)!.length) return null;
  parts.push(m.rings ? { level, rings: m.rings } : { level, codes: area.codes });
  return { m, event, level, ends, why: !known.length ? "new" : there.length ? "wider" : "worse", ...area };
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
  ({ text }) => text.includes("UNTIL FURTHER NOTICE"),
  ({ a }) => a.tags.includes("OBSERVED"),
  ({ a }) => a.tags.includes("TORNADO POSSIBLE"),
  ({ a }) => a.tags.includes("CONSIDERABLE"),
  ({ a }) => a.tags.includes("DESTRUCTIVE"),
  ({ a }) => floodLevel(a) === 1,
  ({ a }) => floodLevel(a) === 2,
];

/** "...T18:45:00-06:00" → -360; undefined for a time in UTC, or without a zone. */
function minutesFromUtc(iso: string | null | undefined): number | undefined {
  const [, sign, h, m] = /([+-])(\d\d):?(\d\d)$/.exec(iso ?? "") ?? [];
  return sign ? (Number(h) * 60 + Number(m)) * (sign === "-" ? -1 : 1) : undefined;
}

/**
 * What goes to a phone, before encryption. Short names, since it all has to fit into one message:
 *
 * v 1 · t "warn" · k event · i message id · r earlier messages, where the event has no number · e kind, in English ·
 * s, o, x when it was sent, begins and ends (seconds) · u the place's time at its end, in minutes from UTC, and w at its
 * start where that differs · d danger 0-3 in halves (dangerLevel in told.ts) · f what makes it that, see FLAGS ·
 * n which of its emergencies the text only names, as in f, for the alarm that wakes people · h headline · g rings [lat, lon, lat, lon…], inside being inside an odd number of them, or else z zones and counties,
 * y fire weather zones · at when we sent it (ms)
 *
 * One too long for that comes without its area and with p 1: the phone looks for itself.
 *
 * Only browsers get c 1: it goes on, but it ends at another time or no longer reaches as far as it did. And t "over",
 * with v, k, i, r, e, s and at: it has ended (`packOver`).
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
    ...(event === a.id && a.references && { r: a.references.slice(-5) }),
    e: a.event,
    s: seconds(a.sent),
    ...(a.onset && { o: seconds(a.onset) }),
    x: Math.round(ends / 1000),
    ...(zone != null && { u: zone }),
    ...(before != null && before !== zone && { w: before }),
    d: level,
    f: FLAGS.reduce((f, says, i) => f | (says(m) ? 1 << i : 0), 0),
    ...(m.named && { n: m.named }),
    ...(change && { c: 1 }),
    h: headline.length > 160 ? `${headline.slice(0, 157)}…` : headline,
    at,
  };
  const zones = codes.filter((c) => !c.startsWith("fire/")).map((c) => c.split("/")[1]);
  const fire = codes.filter((c) => c.startsWith("fire/")).map((c) => c.split("/")[1]);
  const short = (n = 0) => Math.round(n * 1000) / 1000;
  const whole = JSON.stringify({ ...about, ...(rings ? { g: rings.map((ring) => ring.flatMap(([lon, lat]) => [short(lat), short(lon)])) } : { z: zones, ...(fire.length && { y: fire }) }) });
  return Buffer.byteLength(whole) <= MAX_BYTES ? whole : JSON.stringify({ ...about, p: 1 });
}

/** Whether phones that want warnings only want this one. */
export const isWarning = (a: WeatherAlert) => alertMatchesLevel(a, "warnings");

/** That it's over, for the browsers that may be showing it. */
export function packOver({ m, event }: Pick<Change, "m" | "event">, at: number): string {
  const { a } = m;
  const refs = (a.references ?? []).slice(-5);
  return JSON.stringify({ v: 1, t: "over", k: event, i: a.id, ...(event === a.id && refs.length && { r: refs }), e: a.event, s: Math.round(Date.parse(a.sent) / 1000), at });
}

/** A warning told about that still goes on, as its last message has it. */
interface On {
  ends: number;
  sent: number;
  rings?: Rings;
  codes?: string[];
}
/** By event, as in ToldAreas. */
export type StillOn = Record<string, On>;

/** Something else than was told, about a warning that isn't news: for the notifications browsers may still be showing. */
export interface Change {
  m: Message;
  event: string;
  level: number;
  ends: number;
  /** changed: it goes on, until another time or in a smaller area. over: it has ended here, before its time. */
  why: "changed" | "over";
  /** Where that changes something: these small squares, or everywhere in these zones and counties. */
  small: string[];
  codes: string[];
}

/** With less than this left, the time in the notification says it soon enough. Every message has to be shown by a browser. */
const WORTH_MS = 10 * 60_000;

/**
 * What a batch of messages changes about warnings told about earlier, and what goes on from here. `news`: what the same
 * batch has to tell about anyway, which needs no correction there.
 */
export function noteChanges(on: StillOn, messages: readonly Message[], news: readonly News[], told: ToldAreas, now: number): Change[] {
  const going = inForce(messages);
  const nameOf = (m: Message) => [eventOf(m.a, (name) => told[name]?.ends), m.a.id, ...(m.a.references ?? [])];
  const about = new Map<string, Message[]>();
  for (const m of messages) {
    const event = nameOf(m).find((name) => on[name]);
    if (event && sentAt(m) > on[event]!.sent) about.set(event, [...(about.get(event) ?? []), m]);
  }
  const changes: Change[] = [];
  for (const [event, all] of about) {
    const was = on[event]!;
    const last = all.reduce((a, b) => (sentAt(b) >= sentAt(a) ? b : a));
    // Two parts of one message have the same time: what goes on counts.
    const its = going.filter((g) => all.some((m) => m.a.id === g.a.id));
    const newest = its.reduce<Message | null>((a, b) => (a && sentAt(a) > sentAt(b) ? a : b), null);
    const known = news.filter((n) => n.event === event);
    const soon = was.ends - now < WORTH_MS;
    const add = (m: Message, why: Change["why"], small: string[], codes: string[]) => {
      const squares = new Set(known.flatMap((n) => n.small ?? []));
      const zones = new Set(known.flatMap((n) => n.codes ?? []));
      const left = { small: small.filter((s) => !squares.has(s)), codes: codes.filter((c) => !zones.has(c)) };
      if (left.small.length || left.codes.length) changes.push({ m, event, level: dangerLevel(m.a), ends: endOf(m.a, now), why, ...left });
    };
    if (!newest) {
      if (!soon) add(last, "over", was.rings ? [...smallSquaresOf(was.rings)] : [], was.codes ?? []);
      delete on[event];
      continue;
    }
    const ends = endOf(newest.a, now);
    const moved = Math.abs(ends - was.ends) >= 60_000 && !(soon && ends < was.ends);
    if (was.rings && newest.rings) {
      // The NWS trims a storm's shape every few minutes. Only who was surely in it and surely no longer is hears of
      // that: for everybody else near its edge it would be one more message about nothing.
      const small = moved ? new Set([...smallSquaresOf(was.rings), ...smallSquaresOf(newest.rings)]) : soon ? [] : smallLeftBy(newest.rings, was.rings);
      add(newest, "changed", [...small], []);
      on[event] = { ends, sent: sentAt(newest), rings: newest.rings };
    } else if (was.codes) {
      const still = new Set(its.flatMap((m) => m.codes));
      const over = new Set(all.flatMap((m) => m.codes).filter((c) => !still.has(c)));
      if (!soon && over.size) add(last, "over", [], was.codes.filter((c) => over.has(c)));
      if (moved) add(newest, "changed", [], was.codes.filter((c) => newest.codes.includes(c)));
      on[event] = { ends: Math.max(ends, ...(newest.codes.length < was.codes.length && !moved ? [was.ends] : [])), sent: sentAt(newest), codes: [...new Set([...was.codes.filter((c) => !over.has(c)), ...still])] };
    }
  }
  for (const n of news) {
    const known = on[n.event];
    // Of zones, several messages of one time can be about different ones.
    const codes = n.m.rings ? undefined : [...new Set([...(known?.codes ?? []), ...n.m.codes])];
    on[n.event] = { ends: n.ends, sent: sentAt(n.m), ...(n.m.rings ? { rings: n.m.rings } : { codes }) };
  }
  for (const [event, { ends }] of Object.entries(on)) if (ends < now) delete on[event];
  return changes;
}

/** A message whose area is too long to be sent whole: only what of it is in these big squares, and the zones that are there. */
export function cutNews(n: Pick<News, "m" | "event" | "level" | "ends">, at: number, squares: readonly string[], isThere: (code: string) => boolean, change = false): string {
  const { m } = n;
  return packNews({ ...n, m: { ...m, rings: m.rings && squares.flatMap((s) => cutTo(m.rings!, s)), codes: m.codes.filter(isThere) } }, at, change);
}
