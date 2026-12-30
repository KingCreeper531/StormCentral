/**
 * Asks one source for its warnings and reads them. Runs in the worker (./worker), so that no file from a stranger is ever
 * read where the app answers. A list's files never change: each is loaded and read once.
 */
import { gravity } from "../../world/order";
import { CAP_MOST, readCap, type Message, type Regions } from "../../world/cap";
import { inEffect, type Out } from "../../world/in-effect";
import type { WorldSource } from "../../world/sources";
import { readHongKong, readMalaysia } from "../../world/plain";
import type { CountryRead } from "../../world/types";
import { kids, readXml, textOf, unescape, type Node } from "../../world/xml";
import { fetchStraight } from "../fetch-straight";
import { germanAreas } from "./german-areas";
import { together } from "./outlines";
import { gatherJapan, newJapan, type JapanMemory } from "./japan";
import { EMPTY_MS, HAD_MS, IN_ARCHIVE, inDoubt, notOver, remembered, sentOf, SOON_MS, staying, takenBy, type Before, type Trail } from "./stay";
import { unzip } from "./zip";

export interface Got {
  read: CountryRead;
  out: Out[];
  /** Of those that only stay (./stay): when a list was last read that had them. */
  stayed?: Record<string, number>;
  /** Files it names that didn't come: asked for again soon, without the list (`again`). */
  missing?: true;
  /** At least one file came that we didn't have, */
  came?: true;
  /** or one is missing that wasn't before. */
  anew?: true;
  /** Its server wants to be left alone for so long. */
  waitMs?: number;
  /** For a restart (./stay). */
  trail?: Trail;
  /** The list named nothing, all of a sudden, and what's here is from the one before: that one stays the kept one. */
  empty?: true;
}
/** What is remembered of a source from one time to the next. */
export interface Memory {
  /** By address, */
  files: Map<string, Message>;
  /** when one was last asked for in vain, and how often something unusable came, */
  tries: Map<string, { at: number; unusable: number; /** Its server says there's no such file. */ none: boolean }>;
  /** and of a list: what it said when it could last be read, and when it was changed. */
  lists: Map<string, { body: Buffer; tag: string | null }>;
  /** Epoch ms: until then its server wants to be left alone after an answer nobody could read. */
  notBefore?: number;
  /** Files that got "too many requests", and until when their server wants to be left alone, epoch ms; and all of them, after two such answers in a row. Neither is asked for between two rounds. */
  refused: Map<string, number>;
  allRefused?: number;
  /** What was missing the last time (Japan's: by office and danger, with its newest file). */
  missed: ReadonlySet<string>;
  /** What the last answer had, from before a restart too. */
  before?: Before;
  /** Since when its list has had nothing in it, where we have nothing (left) of before, epoch ms. Over a restart too. */
  emptySince?: number;
  /** Japan's alone. */
  japan?: JapanMemory;
}
export const newMemory = (): Memory => ({ files: new Map(), tries: new Map(), lists: new Map(), refused: new Map(), missed: new Set() });

/** Outlines by number, for the sources whose messages have such numbers and no shapes. */
const REGIONS: Partial<Record<string, Regions>> = {
  de: germanAreas,
  ie: (codes) => {
    const { lacking, ...shape } = together("irish", codes);
    return { ...shape, bad: 0, missing: lacking };
  },
};

/** Whether a file is left alone now. `again`: between two rounds. */
export type Rests = (url: string, again: boolean) => boolean;
const restsIn = (memory: Memory, stopped: () => boolean): Rests => (url, again) => stopped() || [memory.allRefused, memory.refused.get(url)].some((until) => until != null && (again || Date.now() < until));

/** Identifiers that are remembered over a restart. */
const KNOWN_MOST = 500;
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
/** Between two rounds one file after the other, and none is begun after this long: the others' rounds don't wait. */
export const AGAIN_FOR_MS = 5_000;
/** And no more than so many: one that refuses at once would get hundreds of requests a minute. */
export const AGAIN_MOST = 20;
/** In a round, files that failed before: once one of them, or of the new ones, has kept us waiting, none is begun after this long. Room for two turns. */
const FAILED_FOR_MS = 25_000;
/** And this is the end for them then, for the other countries' sake. */
const FAILED_END_MS = 35_000;
/** An answer that long in coming, and then none, has kept us waiting. */
const WAITED_MS = 10_000;
/** For all of a source's round, whatever hangs: what was read by then counts, as a list with a gap. Before keep.ts takes the process for stuck, and all of it is lost. */
export const ROUND_MS = 75_000;
/** After 429, "too many requests": what its server asks for, but never longer than this. A new red warning waits as long. */
const WAIT_MOST_MS = 10 * 60_000;
/** What an address answered in place of the file. `waitMs` only with 429: any other error is asked again as soon as ever. */
export class Refused extends Error {
  constructor(readonly status: number, host: string, readonly waitMs?: number) {
    super(`${status} from ${host}`);
  }
}
/** Seconds, or a date. */
const secondsOf = (after: string | null) => (after == null ? 0 : /^\s*\d+\s*$/.test(after) ? Number(after) * 1000 : Math.max(0, Date.parse(after) - Date.now()) || 0);
const PATIENCE_MS = 20_000;
/** So long files are begun. What isn't there then counts as missing and comes the next time. */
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
    throw new Refused(res.status, new URL(url).host, res.status === 429 ? Math.min(secondsOf(res.headers.get("retry-after")), WAIT_MOST_MS) : undefined);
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

class RoundOver extends Error {}
/** Rejects whatever isn't answered when a round is over. */
function within(ms: number, how: Ask): { how: Ask; end: number; over: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RoundOver("the round is over")), ms);
  });
  late.catch(() => {});
  return { how: (...asked) => Promise.race([how(...asked), late]), end: Date.now() + ms, over: () => clearTimeout(timer) };
}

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
  const round = within(ROUND_MS, how);
  let waitMs: number | undefined;
  const listed: readonly string[] = source.feed.kind === "list" || source.feed.kind === "plain" ? source.feed.urls : source.feed.kind === "jma" ? [source.feed.url, source.feed.week] : [source.feed.url];
  if (!again && Date.now() >= (memory.allRefused ?? 0)) memory.allRefused = undefined;
  /** Files refused with 429, one after the other as their answers come. */
  let inRow = 0;
  let stopped = false;
  const heard: Ask = async (url, most, since) => {
    if (waitMs != null) throw new Error("its server wants to be left alone");
    const isList = listed.includes(url);
    const got = await round.how(url, most, since).catch((err: unknown) => {
      if (err instanceof Refused) {
        if (err.status !== 429) inRow = 0;
        else if (isList) waitMs = Math.max(waitMs ?? 0, err.waitMs ?? 0);
        else {
          memory.refused.set(url, Date.now() + (err.waitMs ?? 0));
          if (++inRow < 2) throw err;
          stopped = true;
          memory.allRefused = Math.max(memory.allRefused ?? 0, Date.now() + (err.waitMs ?? 0));
        }
      }
      throw err;
    });
    if (!isList) {
      inRow = 0;
      memory.refused.delete(url);
    }
    if (got !== "same") goodMs = Math.max(goodMs, got.goodMs ?? 0);
    return got;
  };
  try {
    const { before } = memory;
    const lists = source.feed.kind === "list" ? source.feed.urls.every((url) => memory.lists.has(url)) : !!memory.japan?.seen;
    const got = await read(source, memory, now, heard, fresh, again && before && lists ? before.at : null, round.end, restsIn(memory, () => stopped));
    for (const [url, list] of fresh) memory.lists.set(url, list);
    // Nothing is remembered of an empty list: the last one that named something still counts.
    if (!got.empty) [memory.before, memory.emptySince] = [{ out: got.out, warnings: got.out.map((o) => o.warning), at: got.read.readAt, stayed: got.stayed ?? {}, trail: got.trail ?? null }, undefined];
    return { ...limited(got), ...(waitMs != null && { waitMs }) };
  } catch (err) {
    if (goodMs) memory.notBefore = now + goodMs;
    throw waitMs != null ? Object.assign(new Error("429"), { waitMs }) : err;
  } finally {
    round.over();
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
async function read(source: WorldSource, memory: Memory, now: number, how: Ask, fresh: Memory["lists"], listed: number | null, end: number, rests: Rests): Promise<Got> {
  if (source.feed.kind === "jma") return gatherJapan(source, source.feed, (memory.japan ??= newJapan(memory.before?.out)), now, how, listed, end, memory, rests);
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
  /** The list's time. */
  const at = listed ?? now;
  const { before } = memory;
  const messages: Message[] = [];
  const addressOf = new Map<Message, string>();
  /** All it names, and since when; and those of them that couldn't be read, for whatever reason. */
  const named = new Map<string, number>();
  const name = (address: string) => void named.set(address, named.get(address) ?? before?.trail?.named[address] ?? at);
  const gaps: string[] = [];
  const have = (m: Message, address: string) => {
    messages.push(m);
    addressOf.set(m, address);
  };
  let missing = false as boolean;
  let came = false as boolean;
  let anew = false as boolean;
  let madeAt: number | null = null;
  let newest = 0;
  const take = (file: Buffer): Message | null => {
    try {
      return readCap(text(file), source, REGIONS[source.id]);
    } catch {
      return null;
    }
  };

  /** Nothing in it at all, all of a sudden: what we had, in doubt, for a while (EMPTY_MS). The country is quiet, or where a list with nothing in it could be believed, incomplete: never "none", also when the last one we had has run out meanwhile. */
  const emptied = (): Got | null => {
    if (source.quietDays == null && source.lists !== "in-effect") return null;
    const had = before && now - before.at <= HAD_MS ? before : undefined;
    if (had) {
      const holds = had.warnings.some((w) => notOver(w, now));
      if (had.emptySince == null && !holds) return null;
      had.emptySince ??= now;
      // All that was left was about to end: that's no reason to call the list strange once it has.
      if (!holds && !had.warnings.some((w) => notOver(w, had.emptySince! + SOON_MS))) return null;
    }
    // After a day without a list nobody knows what there was: nothing, or something that is missing now.
    else memory.emptySince ??= before?.emptySince ?? now;
    if (now - (had?.emptySince ?? memory.emptySince!) > EMPTY_MS) return null;
    const out = had ? had.out.filter((o) => notOver(o.warning, now)).map(inDoubt) : [];
    return { read: { readAt: now, madeAt, unread: source.quietDays == null ? 1 : 0, undrawn: out.filter((o) => !o.warning.area || o.warning.area.lacking).length, newestAt: null }, out, empty: true };
  };

  if (source.feed.kind === "zip") {
    const { url } = source.feed;
    const all = unzip(await get(url, ZIP_MOST), { files: 2_000, bytes: UNZIPPED_MOST });
    if (!all.length) {
      const had = emptied();
      if (had) return had;
    }
    for (const file of all) {
      const m = file && take(file);
      if (m) have(m, IN_ARCHIVE);
      else gaps.push(IN_ARCHIVE);
    }
    const made = Date.parse((fresh.get(url) ?? memory.lists.get(url))!.tag ?? "");
    if (Number.isFinite(made)) madeAt = made;
  } else {
    const files = new Set<string>();
    let entries = 0;
    for (const url of source.feed.urls) {
      const list = readXml(text(await get(url, LIST_MOST)));
      const channel = list.tag === "rss" ? kids(list, "channel")[0] : list.tag === "feed" ? list : undefined;
      // An error page that is well-formed isn't an empty list.
      if (!channel) throw new Error("not a list");
      const all = [...kids(channel, "item"), ...kids(channel, "entry")];
      entries += all.length;
      for (const item of all) newest = Math.max(newest, dateOf(item) || 0);
      const items = source.lists === "in-effect" ? all : all.filter((item) => !(now - dateOf(item) > OLD_MS));
      // One entry for each region, and the same file behind many of them (MeteoAlarm): each counts once.
      const links = [...new Set(items.map(linkOf))];
      for (const [i, link] of links.entries()) {
        // Jamaica's says that there's nothing by an entry that is the list itself.
        if (link === url) continue;
        name(link);
        // Nowhere but where the list itself is, or its service says its files are. Of those that are left out nobody knows what they say.
        if (i < FILES_MOST && URL.canParse(link) && new URL(link).origin === (source.files ?? new URL(url).origin)) files.add(link);
        else gaps.push(link);
      }
    }
    if (!entries) {
      const had = emptied();
      if (had) return had;
    }
    for (const known of [memory.files, memory.tries, memory.refused]) for (const url of known.keys()) if (!files.has(url)) known.delete(url);
    const tried = (url: string) => memory.tries.get(url) ?? { at: 0, unusable: 0, none: false };
    const leftAlone = (url: string) => tried(url).unusable >= TRIES && Date.now() - tried(url).at < UNUSABLE_MS;
    // New ones first, then the one that was asked for longest ago: else some that never answer would keep the others from their turn.
    const again = listed != null;
    const todo = [...files].filter((url) => !memory.files.has(url) && !leftAlone(url) && !(again && tried(url).none)).sort((a, b) => tried(a).at - tried(b).at).slice(0, again ? AGAIN_MOST : undefined);
    const began = Date.now();
    let waited = false;
    const enough = (url: string) => (listed != null ? AGAIN_FOR_MS : tried(url).at && waited ? FAILED_FOR_MS : ENOUGH_MS);
    const failed = within(FAILED_END_MS, how);
    const next = async () => {
      for (let url = todo.shift(); url && Date.now() - began < enough(url) && Date.now() < end; url = todo.shift()) {
        if (rests(url, again)) continue;
        const asked = Date.now();
        let [none, cut] = [false, false];
        const got = await (tried(url).at && waited ? failed.how : how)(url, CAP_MOST, null).catch((err: unknown) => {
          none = err instanceof Refused && (err.status === 404 || err.status === 410);
          cut = err instanceof RoundOver;
          return null;
        });
        const m = got && got !== "same" ? take(got.body) : null;
        if (m) {
          memory.files.set(url, m);
          came = true;
          continue;
        }
        // Not had, or a page of the server's own in its place (Mexico's): missing until it comes.
        if (!got && Date.now() - asked >= WAITED_MS) waited = true;
        // One that was cut off is the first the next time: it may have been about to come.
        // Something unusable counts once a round: between two of them a file that is just being made would use up all its tries.
        memory.tries.set(url, { at: cut ? 1 : Date.now(), unusable: tried(url).unusable + (got && !again ? 1 : 0), none });
      }
    };
    await Promise.all(Array.from({ length: listed != null ? 1 : AT_ONCE }, next));
    failed.over();
    const missed = new Set<string>();
    for (const url of files) {
      const m = memory.files.get(url);
      if (m) {
        have(m, url);
        continue;
      }
      gaps.push(url);
      missed.add(url);
      if (!memory.missed.has(url)) anew = true;
      if (!leftAlone(url) && !tried(url).none && !rests(url, true)) missing = true;
    }
    memory.missed = missed;
  }
  const read = new Set(messages.map((m) => m.id.toLowerCase()));
  const known = new Set(source.lists === "sent" ? [...(before?.trail?.known ?? []).filter((id) => !read.has(id)), ...read] : []);
  const kept = remembered(before?.trail?.taken ?? {}, messages, source, named, at);
  const sent = sentOf(source.id, before, kept.taken);
  const { undrawn, lapsed, ...is } = inEffect(messages, source, now, { taken: kept.gone, doubted: kept.doubted, known, sent });
  const from: Trail["from"] = {};
  const doubtful = new Set(is.out.flatMap((o) => (o.warning.maybeWithdrawn ? [o.warning.id] : [])));
  for (const [m, address] of addressOf) for (const { warning: w } of m.warnings) from[w.id] = { address, since: named.get(address) ?? at, ...(doubtful.has(w.id) && { doubt: true as const }) };
  const says: CountryRead = { readAt: at, madeAt, unread: gaps.length + lapsed, undrawn, newestAt: Math.max(newest, ...messages.map((m) => m.sent)) || null };
  // Only a list with a gap leaves room for what it doesn't show: one that lapsed was read like all the others.
  const rest = gaps.length && before ? staying(before, now, source, { ...is, messages, at, named, gaps }) : { out: is.out, stayed: {}, from: {} };
  const ids = new Set(rest.out.map((o) => o.warning.id));
  const lacking = rest.out.filter((o) => rest.stayed[o.warning.id] && (!o.warning.area || o.warning.area.lacking)).length;
  return {
    read: { ...says, undrawn: undrawn + lacking },
    out: rest.out,
    ...(Object.keys(rest.stayed).length && { stayed: rest.stayed }),
    ...(missing && { missing: true as const }),
    ...(came && { came: true as const }),
    ...(anew && { anew: true as const }),
    trail: { named: Object.fromEntries(named), from: { ...Object.fromEntries(Object.entries(from).filter(([id]) => ids.has(id))), ...rest.from }, taken: takenBy(kept.taken, addressOf, named, at, source.lists === "sent", sent), known: [...known].slice(-KNOWN_MOST) },
  };
}
