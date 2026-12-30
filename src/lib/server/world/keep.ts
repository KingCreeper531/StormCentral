import "server-only";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { trueNow } from "../../feeds/true-time";
import { SOURCES, type WorldSource } from "../../world/sources";
import type { IssuerWords } from "../../world/types";
import { keepDir } from "../hazard-packs-file";
import { keptHelper } from "./helper";
import type { Answered, Asked } from "./answered";

/**
 * Other countries' warnings, ready for everybody. A process beside the app asks one source after the other, each as often as its entry
 * says, and only while somebody has looked at any of them lately. The app never waits for it: whoever asks gets what's
 * there, with its age. Nothing of the US's or Canada's goes this way.
 */
const FILE = path.join(process.cwd(), "src/lib/server/data/world-worker.mjs");
/** After this long without anybody the asking ends. The next one hears how old it is, and gets the new ones in a moment. */
const WANTED_MS = 30 * 60_000;
/** One source, with all its files. */
const PATIENCE_MS = 90_000;
/** All of them for the first time takes a good minute. What hasn't come by then counts as one we can't get. */
const FIRST_ROUND_MS = 3 * 60_000;
/** After one that failed. Each time twice as long, up to its usual interval. */
const AGAIN_MS = 15_000;
/** Files of its list that didn't come are asked for again so soon, each time after the last: three times in a row, then with each round until the list is whole. */
const MISSING_MS = [20_000, 60_000, 120_000];
/** A list that has nothing in it all of a sudden is asked for again so soon, twice: it may be there again. */
const EMPTY_AGAIN_MS = [20_000, 60_000];
/** After a "too many requests" that doesn't say for how long, once: it may be a matter of seconds. */
const REFUSED_AGAIN_MS = 60_000;
/** A look at those can take: one is begun within its first five seconds, and has twenty to answer (AGAIN_FOR_MS, PATIENCE_MS in ./gather). */
const LOOK_MS = 25_000;
/** Its memory, in MB: enough for 1,400 messages of Germany's at once. What's over it ends that process, not the app. */
const ROOM = 320;

type Read = Exclude<Answered, { failed: string }>;
export interface Known extends Omit<Read, "pack" | "source" | "words" | "unkept" | "stayed" | "missing" | "came" | "anew" | "waitMs" | "trail" | "empty" | "emptySince"> {
  /** From before this server started, and its source hasn't answered since: told as an old list however new it is. */
  kept?: true;
  pack: string | null;
  words: Map<string, IssuerWords[]>;
}
interface Due {
  at: number;
  failures: number;
  /** Next come only the files that didn't, and the list again at `round`. */
  again?: { round: number };
  /** How often that was done since its list was last whole, a file came, or another one was missing. */
  times?: number;
  /** How often in a row its list had nothing in it, all of a sudden. */
  empty?: number;
  /** "Too many requests" was the last answer. */
  refused?: true;
}
interface State {
  known: Map<string, Known>;
  packs: Map<string, { bytes: Uint8Array<ArrayBuffer>; until: number }>;
  due: Map<string, Due>;
  wantedAt: number;
  helper: ReturnType<typeof keptHelper>;
  busy: boolean;
  /** When the asking began, at the start or after a time without anybody. */
  since?: number;
  /** What was kept from before the start has been looked for. */
  restored?: true;
  timer?: ReturnType<typeof setTimeout>;
  /** Whose place somebody waits for. */
  first: Set<string>;
  told: Set<string>;
}
/** One for the process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralWorld?: State };
const s: State = (g.__stormcentralWorld ??= { known: new Map(), packs: new Map(), due: new Map(), wantedAt: 0, helper: keptHelper(FILE, ROOM, PATIENCE_MS), busy: false, first: new Set(), told: new Set() });

/** Those that are shown: compared with the issuer's own page. */
export const shown = (): readonly WorldSource[] => SOURCES.filter((x) => x.compared);
/**
 * On our server only: elsewhere (Vercel, a computer at home) every copy would ask the sources for itself. And not with
 * `WORLD_WARNINGS=off`, for when the US's warnings need all the room the server has.
 */
export const kept = () => process.env.WORLD_WARNINGS?.trim().toLowerCase() !== "off" && !process.env.VERCEL && !process.env.ON_DEMAND && process.env.BUILD_TARGET !== "desktop";

/** Said once each, or a source that is down for a week would fill the log. */
function tell(what: string) {
  if (s.told.has(what) || s.told.size > 200) return;
  s.told.add(what);
  console.error(`[world] ${what}`);
}

/** Somebody looks; at a place, `ids` are its sources: they're asked before the others when nothing is known of them. */
export function want(ids: readonly string[] = []): void {
  s.wantedAt = Date.now();
  for (const id of ids) if (!heard(id)) s.first.add(id);
  if (s.timer || s.busy || !kept()) return;
  s.since = Date.now();
  const dir = s.restored ? null : keepDir();
  s.restored = true;
  if (dir) void restore(dir);
  else next();
}

/** Whether the source itself has answered since the start. */
const heard = (id: string) => s.known.has(id) && !s.known.get(id)!.kept;

/** The lists from before the start, one after the other, before any source is asked. No hurry for the start: it's when the first one looks. */
async function restore(dir: string): Promise<void> {
  s.busy = true;
  try {
    for (const { id } of shown()) {
      const got = await s.helper.ask<Asked, Answered>({ source: id, now: trueNow(), dir, kept: true });
      if (!("failed" in got)) put(id, got, true);
      await new Promise((r) => setImmediate(r));
    }
  } catch {
    // The file did that to the helper, or there's none: the sources are asked as if nothing had been kept.
  }
  s.busy = false;
  next();
}

function next(): void {
  clearTimeout(s.timer);
  s.timer = undefined;
  if (s.busy) return;
  const now = Date.now();
  if (now - s.wantedAt > WANTED_MS) {
    // Nobody looks: that process and its memory go too.
    s.helper.stop();
    return;
  }
  const all = shown().map((x) => ({ x, due: s.due.get(x.id) }));
  const rounds = all.map(({ x, due }) => ({ x, at: due?.again?.round ?? due?.at ?? 0 })).sort((a, b) => Number(b.at <= now && s.first.has(b.x.id)) - Number(a.at <= now && s.first.has(a.x.id)) || a.at - b.at);
  const first = rounds[0];
  if (!first) return;
  // Files that didn't come: only where nobody's round is due before it can be over. With one source slow the others' lists come as ever.
  const missing = all.flatMap(({ x, due }) => (due?.again ? [{ x, at: due.at }] : [])).sort((a, b) => a.at - b.at)[0];
  if (missing && first.at > now + LOOK_MS && missing.at <= now) return void one(missing.x, true);
  // Never two within a second, so that the first look at all of them isn't one burst either.
  if (first.at > now) {
    s.timer = setTimeout(next, Math.min(first.at - now, missing && missing.at > now ? missing.at - now : Infinity, WANTED_MS));
    s.timer.unref?.();
    return;
  }
  void one(first.x);
}

/** When a source that has answered is asked the next time, and for what. */
function afterwards(due: Due | undefined, again: boolean, { missing, came, anew, empty, waitMs }: Pick<Read, "missing" | "came" | "anew" | "empty" | "waitMs">, everyMs: number): Due {
  const now = Date.now();
  // "Too many requests": nothing for as long as it says, and never sooner than its usual time.
  if (waitMs != null) return { at: now + Math.max(everyMs, waitMs), failures: 0 };
  if (empty) {
    const n = due?.empty ?? 0;
    return { at: now + Math.min(EMPTY_AGAIN_MS[n] ?? everyMs, everyMs), failures: 0, empty: n + 1 };
  }
  const round = (again && due?.again?.round) || now + everyMs;
  if (!missing) return { at: round, failures: 0 };
  // One that had to yield until the round came isn't one.
  const times = came || anew ? 0 : (due?.times ?? 0) + (again ? 1 : 0);
  const soon = now + (MISSING_MS[times] ?? Infinity);
  return soon < round ? { at: soon, failures: 0, again: { round }, times } : { at: round, failures: 0, times };
}

/** `again`: only the files that didn't come with its last list. */
async function one(source: WorldSource, again = false): Promise<void> {
  s.first.delete(source.id);
  s.busy = true;
  const due = s.due.get(source.id);
  // Built by postinstall. Without it every country counts as one we can't get, and the log says why.
  if (!existsSync(FILE)) tell(`no ${FILE}: run scripts/build-world-worker.mjs`);
  // In a step of its own: a process that can't even be started is a failed question like any other.
  const got = await Promise.resolve().then(() => s.helper.ask<Asked, Answered>({ source: source.id, now: trueNow(), dir: keepDir(), ...(again && { again: true as const }) })).catch((err: unknown): Answered => ({ source: source.id, failed: err instanceof Error ? err.message : "?" }));
  s.busy = false;
  if ("failed" in got) {
    const failures = (due?.failures ?? 0) + 1;
    // Never longer than a round, or it would be silent for long after its service is back.
    const refused = got.waitMs != null;
    const pause = !refused ? Math.min(AGAIN_MS * 2 ** (failures - 1), source.everyMs) : got.waitMs || due?.refused ? Math.max(source.everyMs, got.waitMs!) : REFUSED_AGAIN_MS;
    s.due.set(source.id, { at: Date.now() + pause, failures, times: due?.times, ...(refused && { refused }) });
    if (failures === 3) tell(`${source.id} can't be had: ${got.failed}`);
  } else {
    s.due.set(source.id, afterwards(due, again, got, source.everyMs));
    put(source.id, got);
    if (got.unkept) tell(`the lists can't be kept for the next start: ${got.unkept}`);
  }
  s.timer = setTimeout(next, 1_000);
  s.timer.unref?.();
}

export function put(id: string, { pack, words, read, warnings, box, exact, boxes }: Read, kept = false): void {
  const drawn = warnings.some((w) => w.area);
  const name = drawn ? createHash("sha1").update(pack).digest("base64url").slice(0, 16) : null;
  const now = Date.now();
  const before = s.known.get(id)?.pack;
  // A page may still have the list from before.
  if (before && before !== name) s.packs.get(before)!.until = now + 10 * 60_000;
  if (name) s.packs.set(name, { bytes: s.packs.get(name)?.bytes ?? new Uint8Array(pack), until: Infinity });
  for (const [k, p] of s.packs) if (p.until < now) s.packs.delete(k);
  s.known.set(id, { ...(kept && { kept }), read, warnings, box, exact, boxes, pack: name, words: new Map(Object.entries(words)) });
}

/** Waits a moment for sources nobody has asked for yet: the first look at a place after a quiet night. */
export async function soon(ids: readonly string[], ms: number): Promise<void> {
  for (const until = Date.now() + ms; kept() && Date.now() < until && ids.some((id) => !s.known.has(id) && !s.due.get(id)?.failures); ) await new Promise((r) => setTimeout(r, 100));
}

/** Its first answer is still on its way: neither here nor refused. */
export const looking = (id: string) => !heard(id) && !s.due.get(id)?.failures && Date.now() - (s.since ?? 0) < FIRST_ROUND_MS;
export const knownOf = (id: string) => s.known.get(id);
export const packOf = (id: string) => s.packs.get(id)?.bytes;
