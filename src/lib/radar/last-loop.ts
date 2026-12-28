/**
 * The last loops that were on the map, for a page that has no connection: which scans' pictures it had. The pictures
 * themselves are the service worker's (public/sw.js); without their times nothing would ask for them. Only scans whose
 * pictures were really in are noted, so nobody is told of one that isn't there.
 *
 * How long it's shown. Rain moves some 40 mph, a severe storm 60:
 * - up to 20 minutes (OLD_MIN) in its colors, with its age. By then a storm is 13 to 20 miles on, about the width of a
 *   warning. It's also from when on the picture says nothing of "now" anywhere in the app.
 * - then in gray, up to two hours: it still tells where the storms were and which way they went, which is worth having in
 *   a dead zone, but nothing that could pass for the radar's colors of now.
 * - after two hours not at all. That storm is a hundred miles away or gone, and a map with one on it is only wrong.
 *
 * It comes in a file of its own, once a loop has pictures: nobody's first load gets longer by it, and it's there (the
 * service worker has it) before it's needed.
 */
import { takeClock } from "../device-clock";
import { clockIsSure, clockOffset, trueNow } from "../feeds/true-time";
import type { Translator } from "../i18n/core";
import { IEM_TILE_ROOT } from "./frames";
import { OLD_MIN } from "./nowcast-view";

const KEY = "stormcentral:last-loop";
export const KEPT_MS = 2 * 3_600_000;
/** Daily's or the national radar's, the one of the single radar that was looked at, and a long one, which is IEM's. */
const LOOPS = 3;

export interface KeptLoop {
  layer: string;
  /** Oldest first. */
  times: string[];
  /** NOAA's pictures came in the small format (lib/radar/noaa): it's in their addresses. */
  small?: boolean;
  /** The product IEM answered with, which can be another than the one asked for. */
  product?: string;
  /** What this device's clock was off by then, if somebody had told. */
  clock?: number;
}

/** What to do with a picture from `time` when there's no connection to get a newer one. */
export const oldLook = (time: number, now: number): "color" | "gray" | "gone" => (now - time > KEPT_MS ? "gone" : now - time > OLD_MIN * 60_000 || isAhead(time, now) ? "gray" : "color");
/** A scan from the future: this device's clock is slow, and nobody knows how old the picture is. */
const isAhead = (time: number, now: number) => time - now > 5 * 60_000;

function read(now: number, atMost = KEPT_MS): KeptLoop[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    // Earlier versions kept one, by the list of scans alone.
    if (!Array.isArray(all)) return [];
    return (all as KeptLoop[]).filter((l) => typeof l?.layer === "string" && Array.isArray(l.times)).map((l) => ({ ...l, times: l.times.filter((t) => now - Date.parse(t) < atMost) })).filter((l) => l.times.length);
  } catch {
    return []; // Unreadable, or no storage.
  }
}

/** Notes the scans of a loop that are in. A shorter loop (Daily's) doesn't take the older ones of a longer one away. */
export function keepLoop({ times, ...loop }: KeptLoop, now = trueNow()) {
  const all = read(now);
  const last = all.find((l) => l.layer === loop.layer && l.small === loop.small && l.product === loop.product);
  const kept = [...new Set([...(last?.times ?? []), ...times])].sort();
  if (last && all[0] === last && last.times.length === kept.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([{ ...loop, times: kept, ...(clockIsSure() && { clock: clockOffset() }) }, ...all.filter((l) => l.layer !== loop.layer)].slice(0, LOOPS)));
  } catch {
    /* no room, or no storage: nothing to fall back on */
  }
}

/** Before the first look at a kept loop: a phone that is an hour slow would call an old one new. */
export const takeKeptClock = () => {
  const kept = read(trueNow(), Infinity)[0]?.clock;
  if (kept !== undefined) takeClock(kept);
};

/** The loop kept for these layers, the one with the newer scan; undefined when there's none, or it's too old to be shown. */
export const keptLoop = (layers: readonly (string | undefined)[], now = trueNow()): KeptLoop | undefined =>
  read(now)
    .filter((l) => layers.includes(l.layer))
    .sort((a, b) => (b.times.at(-1)! > a.times.at(-1)! ? 1 : -1))[0];

/** Whether IEM's pictures can be had, asked with one tiny picture of the whole world. */
export const iemThere = (): Promise<boolean> =>
  fetch(`${IEM_TILE_ROOT}/nexrad-n0q-900913/0/0/0.png`, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);

/** "Last radar: 14 minutes old, no connection.": `at` is the newest scan's time, `offline` false while a newer one may still come. */
export function oldWords(at: number, now: number, offline: boolean, t: Translator): string {
  const look = oldLook(at, now);
  if (look === "gone") return t("No connection. The last radar is over 2 hours old and isn't shown.");
  const ahead = isAhead(at, now);
  const n = Math.max(0, Math.round((now - at) / 60_000));
  const age = n === 1 ? t("1 minute") : n < 60 ? t("{n} minutes", { n }) : t("{h} h {m} min", { h: Math.floor(n / 60), m: n % 60 });
  return [
    ahead ? (offline ? t("Last radar: no connection, and its age isn't known.") : t("Last radar: its age isn't known, loading a newer one.")) : offline ? t("Last radar: {age} old, no connection.", { age }) : t("Last radar: {age} old, loading a newer one.", { age }),
    look === "gray" && !ahead && t("In gray, as the rain has moved since."),
    offline && t("Elsewhere the map may stay empty."),
  ].filter(Boolean).join(" ");
}
