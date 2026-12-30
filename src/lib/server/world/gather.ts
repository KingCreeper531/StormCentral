/**
 * Asks one source for its warnings and reads them. Runs in the worker (./worker), so that no file from a stranger is ever
 * read where the app answers. A list's files never change: each is loaded and read once.
 */
import { gravity } from "../../world/order";
import { CAP_MOST, readCap, type Message } from "../../world/cap";
import { inEffect, type Out } from "../../world/in-effect";
import type { WorldSource } from "../../world/sources";
import { readHongKong, readMalaysia } from "../../world/plain";
import type { CountryRead } from "../../world/types";
import { kids, readXml, textOf, unescape, type Node } from "../../world/xml";
import { fetchStraight } from "../fetch-straight";
import { germanAreas } from "./german-areas";
import { gatherJapan, newJapan, type JapanMemory } from "./japan";
import { staying, type Before } from "./stay";
import { unzip } from "./zip";

export interface Got {
  read: CountryRead;
  out: Out[];
  /** Of those that only stay (./stay): when a list was last read that had them. */
  stayed?: Record<string, number>;
  /** Files it names that didn't come: asked for again soon, without the list (`again`). */
  missing?: true;
}
/** What is remembered of a source from one time to the next. */
export interface Memory {
  /** By address, */
  files: Map<string, Message>;
  /** when one was last asked for in vain, and how often something unusable came, */
  tries: Map<string, { at: number; unusable: number }>;
  /** and of a list: what it said when it could last be read, and when it was changed. */
  lists: Map<string, { body: Buffer; tag: string | null }>;
  /** Epoch ms: until then its server wants to be left alone after an answer nobody could read. */
  notBefore?: number;
  /** What the last answer had, from before a restart too. */
  before?: Before;
  /** Japan's alone. */
  japan?: JapanMemory;
}
export const newMemory = (): Memory => ({ files: new Map(), tries: new Map(), lists: new Map() });

const LIST_MOST = 3_000_000;
const PLAIN_MOST = 1_000_000;
const ZIP_MOST = 12_000_000;
const UNZIPPED_MOST = 60_000_000;
/** Newest first: what's older than the last so many files of a list has ended in every real one. */
const FILES_MOST = 150;
const AT_ONCE = 3;
/** One in whose place something unusable came so often (Mexico's server has a page of its own for some) is left alone for a while. Never one that only didn't come. */
const TRIES = 8;
const UNUSABLE_MS = 30 * 60_000;
/** Of files that failed before, none is begun after this long, so that a slow service doesn't take the others' time; between two rounds also only one after the other. */
export const AGAIN_FOR_MS = 5_000;
const PATIENCE_MS = 20_000;
/** For all of a source's files. What isn't there by then counts as missing and comes the next time; later keep.ts takes the process for stuck, and what was loaded is lost. */
const ENOUGH_MS = 50_000;
/** Corners of one warning, and of all of a source's: everybody's places are looked up in them, in the app. Japan's 1,805 towns have 130,000 in all, once for each danger. */
const CORNERS_MOST = 40_000;
const CORNERS_ALL = 600_000;
/** A plain name and where the app is told of. Norway's service asks for that much, and nobody's address is in it. */
export const NAME = "StormCentral (github.com/KingCreeper531/StormCentral)";

export type Ask = (url: string, most: number, since: string | null) => Promise<{ body: Buffer; tag: string | null; /** For so many ms it's good, by its server. */ goodMs?: number } | "same">;

/** Only from the host it was sent to, and no further than `most` bytes, counted as they come, unpacked. */
export const ask: Ask = (url, most, since) => load(url, most, since, PATIENCE_MS);
export async function load(url: string, most: number, since: string | null, patienceMs: number): ReturnType<Ask> {
  const until = Date.now() + patienceMs;
  const res = await fetchStraight(url, { headers: { "User-Agent": NAME, ...(since && { "If-Modified-Since": since }) }, signal: AbortSignal.timeout(patienceMs) });
  if (res.status === 304 && since) return "same";
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel();
    throw new Error(`${res.status} from ${new URL(url).host}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  // A second limit beside the signal, which Node doesn't always hear once a body is coming (fetch-straight.ts).
  const reader = res.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`too slow: ${new URL(url).host}`)), Math.max(0, until - Date.now()));
  });
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), late]);
      if (done) break;
      if ((size += value.length) > most) throw new Error(`more than ${most} bytes from ${new URL(url).host}`);
      parts.push(value);
    }
  } catch (err) {
    // Nobody waits for that: it may never answer either.
    reader.cancel().catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }
  const good = Date.parse(res.headers.get("expires") ?? "") - (Date.parse(res.headers.get("date") ?? "") || Date.now());
  return { body: Buffer.concat(parts), tag: res.headers.get("last-modified"), ...(good > 0 && { goodMs: Math.min(good, 10 * 60_000) }) };
}

/** In a list that keeps what's over (Mexico's has 500), what was sent before this has long ended. Longest so far: five days. */
const OLD_MS = 14 * 86_400_000;
/** RSS says it one way, Atom another. NaN without a time: then it's read. */
const dateOf = (item: Node) => Date.parse(textOf(item, "pubDate") || textOf(item, "updated") || textOf(item, "published"));
function linkOf(item: Node): string {
  const links = kids(item, "link");
  const href = (n: Node | undefined) => unescape(/\shref\s*=\s*["']([^"']{1,1000})["']/.exec(n?.attrs ?? "")?.[1] ?? "");
  return links[0]?.text.trim() || href(links.find((l) => /cap\+xml/.test(l.attrs ?? "")) ?? links[0]);
}

const text = (b: Buffer) => new TextDecoder("utf-8").decode(b);

/**
 * Throws when the source's list can't be had whole: what was known before then stays, with its age. `again`: only the files
 * that its last list names and that didn't come. The list isn't asked for, and what comes of it is as old as that is.
 */
export async function gather(source: WorldSource, memory: Memory, now: number, how: Ask = ask, again = false): Promise<Got> {
  if (memory.notBefore && now < memory.notBefore) throw new Error("asked again too soon");
  memory.notBefore = undefined;
  // Remembered only once it could be read: a page in its place would else be "not changed since" for hours.
  const fresh: Memory["lists"] = new Map();
  let goodMs = 0;
  const heard: Ask = async (url, most, since) => {
    const got = await how(url, most, since);
    if (got !== "same") goodMs = Math.max(goodMs, got.goodMs ?? 0);
    return got;
  };
  try {
    const got = await read(source, memory, now, heard, fresh, again && memory.before && (source.feed.kind === "list" ? source.feed.urls.every((url) => memory.lists.has(url)) : !!memory.japan?.seen) ? memory.before.at : null);
    for (const [url, list] of fresh) memory.lists.set(url, list);
    memory.before = { out: got.out, at: got.read.readAt, stayed: got.stayed ?? {} };
    return limited(got);
  } catch (err) {
    if (goodMs) memory.notBefore = now + goodMs;
    throw err;
  }
}

/** What's over the limits has no shape: listed, and counted as one that can't be drawn. The gravest come first. */
export function limited({ read, out, ...rest }: Got, one = CORNERS_MOST, all = CORNERS_ALL): Got {
  let [sum, undrawn] = [0, read.undrawn];
  const kept = out.map((o): Out => {
    const corners = o.exact.reduce((n, rings) => rings.reduce((m, r) => m + r.length / 2, n), 0);
    if (corners <= one && sum + corners <= all) {
      sum += corners;
      return o;
    }
    if (o.warning.area && !o.warning.area.lacking) undrawn++;
    return { ...o, exact: [], warning: { ...o.warning, area: null } };
  });
  return { read: { ...read, undrawn }, out: kept, ...rest };
}

/** `listed`: when the list came that this goes by, or null to ask for it. */
async function read(source: WorldSource, memory: Memory, now: number, how: Ask, fresh: Memory["lists"], listed: number | null): Promise<Got> {
  if (source.feed.kind === "jma") return gatherJapan(source, source.feed, (memory.japan ??= newJapan(memory.before?.out)), now, how, listed);
  const get = async (url: string, most: number): Promise<Buffer> => {
    const before = memory.lists.get(url);
    if (listed != null) return before!.body;
    const got = await how(url, most, before?.tag ?? null);
    if (got === "same") return before!.body;
    fresh.set(url, got);
    return got.body;
  };
  if (source.feed.kind === "plain") {
    const got: unknown[] = [];
    for (const url of source.feed.urls) got.push(JSON.parse(text(await get(url, PLAIN_MOST))));
    const { out, unread, newestAt } = (source.feed.read === "hk" ? readHongKong : readMalaysia)(got, source, now);
    out.sort((a, b) => gravity(b.warning) - gravity(a.warning) || Date.parse(b.warning.sent) - Date.parse(a.warning.sent));
    return { read: { readAt: now, madeAt: null, unread, undrawn: out.length, newestAt }, out };
  }
  const messages: Message[] = [];
  let unread = 0;
  let missing = 0;
  let alone = 0;
  let madeAt: number | null = null;
  let newest = 0;
  const take = (file: Buffer): Message | null => {
    try {
      return readCap(text(file), source, source.regionCode ? germanAreas : undefined);
    } catch {
      return null;
    }
  };

  if (source.feed.kind === "zip") {
    const { url } = source.feed;
    for (const file of unzip(await get(url, ZIP_MOST), { files: 2_000, bytes: UNZIPPED_MOST })) {
      const m = take(file);
      if (m) messages.push(m);
      else unread++;
    }
    const made = Date.parse((fresh.get(url) ?? memory.lists.get(url))!.tag ?? "");
    if (Number.isFinite(made)) madeAt = made;
  } else {
    const named = new Set<string>();
    for (const url of source.feed.urls) {
      const list = readXml(text(await get(url, LIST_MOST)));
      const channel = list.tag === "rss" ? kids(list, "channel")[0] : list.tag === "feed" ? list : undefined;
      // An error page that is well-formed isn't an empty list.
      if (!channel) throw new Error("not a list");
      const all = [...kids(channel, "item"), ...kids(channel, "entry")];
      for (const item of all) newest = Math.max(newest, dateOf(item) || 0);
      const items = source.lists === "in-effect" ? all : all.filter((item) => !(now - dateOf(item) > OLD_MS));
      // One entry for each region, and the same file behind many of them (MeteoAlarm): each counts once.
      const links = [...new Set(items.map(linkOf))];
      // Of those that are left out nobody knows what they say.
      unread += Math.max(0, links.length - FILES_MOST);
      for (const link of links.slice(0, FILES_MOST)) {
        // Jamaica's says that there's nothing by an entry that is the list itself.
        if (link === url) continue;
        // Nowhere but where the list itself is.
        if (URL.canParse(link) && new URL(link).origin === new URL(url).origin) named.add(link);
        else unread++;
      }
    }
    for (const known of [memory.files, memory.tries]) for (const url of known.keys()) if (!named.has(url)) known.delete(url);
    const tried = (url: string) => memory.tries.get(url) ?? { at: 0, unusable: 0 };
    const leftAlone = (url: string) => tried(url).unusable >= TRIES && Date.now() - tried(url).at < UNUSABLE_MS;
    // New ones first, then the one that was asked for longest ago: else some that never answer would keep the others from their turn.
    const todo = [...named].filter((url) => !memory.files.has(url) && !leftAlone(url)).sort((a, b) => tried(a).at - tried(b).at);
    const [until, untilAgain] = [Date.now() + ENOUGH_MS, Date.now() + AGAIN_FOR_MS];
    const next = async () => {
      for (let url = todo.shift(); url && Date.now() < (listed != null || tried(url).at ? untilAgain : until); url = todo.shift()) {
        const got = await how(url, CAP_MOST, null).catch(() => null);
        const m = got && got !== "same" ? take(got.body) : null;
        if (m) memory.files.set(url, m);
        // Not had, or a page of the server's own in its place (Mexico's): missing until it comes.
        else memory.tries.set(url, { at: Date.now(), unusable: tried(url).unusable + (got ? 1 : 0) });
      }
    };
    await Promise.all(Array.from({ length: listed != null ? 1 : AT_ONCE }, next));
    for (const url of named) {
      const m = memory.files.get(url);
      if (m) messages.push(m);
      else missing++;
    }
    unread += missing;
    alone = [...named].filter((url) => !memory.files.has(url) && leftAlone(url)).length;
  }
  const { undrawn, lapsed, ...is } = inEffect(messages, source, now);
  const read: CountryRead = { readAt: listed ?? now, madeAt, unread: unread + lapsed, undrawn, newestAt: Math.max(newest, ...messages.map((m) => m.sent)) || null };
  // Only a list with a gap leaves room for what it doesn't show: one that lapsed was read like all the others.
  const more = missing > alone ? { missing: true as const } : {};
  if (!unread || !memory.before) return { read, out: is.out, ...more };
  const { out, stayed } = staying(memory.before, now, source, { ...is, messages });
  const lacking = out.filter((o) => stayed[o.warning.id] && (!o.warning.area || o.warning.area.lacking)).length;
  return { read: { ...read, undrawn: undrawn + lacking }, out, ...(Object.keys(stayed).length && { stayed }), ...more };
}
