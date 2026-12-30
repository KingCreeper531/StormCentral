/**
 * A warning that we have never vanishes because a new list could only be read in part, or because the server started anew:
 * it stays until it's over, a message that was read takes it back or stands in its place, or a list that was read whole
 * doesn't have it any more. The country counts as "partial" meanwhile, so an empty place in it is never called empty.
 */
import { decodePack } from "../../hazard-packs";
import { speaksOf, type Message } from "../../world/cap";
import { inOrder, means, newestOf, UNCLEAR_MS, until as meantUntil, type Meant, type Out } from "../../world/in-effect";
import type { WorldSource } from "../../world/sources";
import type { WorldWarning } from "../../world/types";
import type { PolygonalGeometry } from "../../geo";
import type { Answered } from "./answered";

type List = Exclude<Answered, { failed: string }>;

/** In place of an address: a file in one archive with all the others (Germany's). When one of those is broken nobody can tell which it is. */
export const IN_ARCHIVE = "";

/** A message that was taken back or replaced. */
export interface Taken {
  /** When the message that did it was sent: one under the same identifier that was sent later is a new one. */
  sent: number;
  /** Its own address, or of one that never came itself that of what took it back; and when a list last named it. */
  address: string;
  named: number;
  /** When it was sent itself, where that's known. */
  own?: number;
  /** What took it back: its address, when a list last named that, its identifier, whether it's a cancellation, and when that ends by itself. */
  by: string;
  seen: number;
  who: string;
  cancels: boolean;
  until: number | null;
  /** That one has left the list. `doubt`: before its end, with the old one still there. A cancellation by mistake, perhaps. */
  left?: true;
  doubt?: true;
}

/** Where a warning came from. `since`: when a list first named that address. `doubt`: a message that was read put it on the warning. */
export interface From {
  address: string;
  since: number;
  doubt?: true;
}

/** What is remembered of a list beside its warnings, over a restart too. */
export interface Trail {
  /** Each address the last list named, and since when it does. */
  named: Record<string, number>;
  /** By the warning's id. */
  from: Record<string, From>;
  /** By identifier in lower case: for a day after a list last named it, for the one that took it back may be gone or not come. */
  taken: Record<string, Taken>;
  /** Identifiers read lately, the last one last. Only where the list keeps what's over: there an update of one nobody knows means something. */
  known: string[];
}

/** What a source's last answer had. */
export interface Before {
  readonly out: Out[];
  /** The same without their shapes, which may be packed. */
  warnings: readonly WorldWarning[];
  /** Its list's time. */
  at: number;
  /** Of those that only stay, when a list last named them, epoch ms. */
  stayed: Record<string, number>;
  /** Null from a list that an older version of the app kept. */
  trail: Trail | null;
  /** Since when the source's list has had nothing in it, epoch ms. */
  emptySince?: number;
}

const outOf = (l: Pick<List, "pack" | "warnings" | "exact" | "words">): Out[] => {
  const shapes = new Map(decodePack(l.pack).map((a) => [a.id, a.geometry as PolygonalGeometry]));
  return l.warnings.map((w): Out => {
    const geometry = shapes.get(w.id);
    return { warning: { ...w, area: w.area && geometry ? { ...w.area, geometry } : null }, exact: l.exact[w.id] ?? [], words: l.words[w.id]! };
  });
};

/** The same from a list that was kept over a restart. Undefined for one that can't be read: then nothing stays, as at the very first start. */
export function beforeOf(l: List | null | undefined): Before | undefined {
  if (!l) return undefined;
  try {
    outOf(l);
  } catch {
    return undefined;
  }
  return packed(l);
}
/** From one as the app gets it. Its shapes stay packed until somebody asks, which is seldom: Germany's of a bad day are too many to have them twice. */
export function packed({ pack, warnings, exact, words, ...l }: List): Before {
  return { get out() { return outOf({ pack, warnings, exact, words }); }, warnings, at: l.read.readAt, stayed: l.stayed ?? {}, trail: l.trail ?? null, emptySince: l.emptySince };
}

/** An empty list where there were warnings may be a fault of the service (Iceland's of Dec 29, 2026, with a snowstorm out): for so long after the first empty one what we had stays, in doubt, if it isn't older than a day. */
export const EMPTY_MS = 3 * 3_600_000;
export const HAD_MS = 24 * 3_600_000;
/** So long after its address was last named one that was taken back is remembered, and no more than so many. */
const TAKEN_MS = 24 * 3_600_000;
const TAKEN_MOST = 500;
export const inDoubt = (o: Out): Out => ({ ...o, warning: { ...o.warning, maybeWithdrawn: true } });
const sure = (o: Out): Out => {
  const warning = { ...o.warning };
  delete warning.maybeWithdrawn;
  return { ...o, warning };
};
/** A warning that ends so soon may have been taken off the list a little before. */
export const SOON_MS = 15 * 60_000;
export const notOver = (w: Pick<WorldWarning, "ends">, now: number): boolean => w.ends == null || Date.parse(w.ends) > now;

/** CAP's identifiers of a warning, in lower case: of a message with several each has a number behind it. */
export const idsOf = (sourceId: string, w: Pick<WorldWarning, "id">): [string, string] => {
  const full = w.id.slice(sourceId.length + 1).toLowerCase();
  return [full, full.replace(/#\d+$/, "")];
};

interface Read {
  out: readonly Out[];
  /** What was read of the new list, */
  messages: readonly Message[];
  /** whom they take back, or put a doubt on (./in-effect), */
  gone: Meant;
  doubted: Meant;
  /** the list's time, */
  at: number;
  /** the addresses it names, and since when, */
  named: ReadonlyMap<string, number>;
  /** and those of them that couldn't be read. */
  gaps: readonly string[];
}

export function staying(before: Before, now: number, source: Pick<WorldSource, "id" | "lists">, { out, messages, gone, doubted, at, named, gaps }: Read): Pick<Before, "out" | "stayed"> & Pick<Trail, "from"> {
  const read = newestOf(messages);
  const had = before.out;
  const shown = new Map(out.map((o) => [o.warning.id, Date.parse(o.warning.sent)]));
  /** Of which only an older one came again, under the same identifier. */
  const older = new Set<string>();
  const known = new Set([...(before.trail?.known ?? []), ...Object.keys(before.trail?.taken ?? {}), ...read.keys(), ...before.warnings.flatMap((w) => idsOf(source.id, w))]);
  // A later update or cancellation for the very same places and danger names only some we never had: maybe the ones between
  // the two. In a list of what holds now an update's old references are the rule, so there only a cancellation (./in-effect).
  const between = new Map<string, number>();
  for (const m of messages) {
    if (m.status !== "Actual" || !(m.type === "Cancel" || (m.type === "Update" && source.lists === "sent")) || m.about.some((id) => known.has(id))) continue;
    for (const of of m.speaks) between.set(of, Math.max(between.get(of) ?? 0, m.sent));
  }
  const newestGap = Math.max(-Infinity, ...gaps.map((g) => named.get(g) ?? at));
  const stayed: Record<string, number> = {};
  const from: Trail["from"] = {};
  const more: Out[] = [];
  for (const o of had) {
    const { warning: w } = o;
    const ids = idsOf(source.id, w);
    // Its own message was read again, not only an older one under the same identifier: what that says counts, also that it's over.
    const sent = Date.parse(w.sent);
    if (sent <= (shown.get(w.id) ?? -Infinity) || ids.some((id) => sent <= (read.get(id)?.sent ?? -Infinity) || means(gone, id, sent))) continue;
    const came = before.trail?.from[w.id];
    const still = !!came && named.has(came.address);
    const lastNamed = still ? at : (before.stayed[w.id] ?? before.at);
    const since = source.lists === "sent" ? Math.min(lastNamed, Math.max(sent, Date.parse(w.begins ?? "") || 0)) : lastNamed;
    if (w.ends != null ? Date.parse(w.ends) <= now : now - since > UNCLEAR_MS) continue;
    // A list of what holds now doesn't name it any more. Only one that came into the list after it can stand in its place:
    // else it was withdrawn. From a list that an older version kept nobody knows its address.
    const left = source.lists === "in-effect" && !still;
    if (left && came && came.address !== IN_ARCHIVE && newestGap <= came.since) continue;
    stayed[w.id] = lastNamed;
    if (shown.has(w.id)) older.add(w.id);
    if (came) from[w.id] = came;
    // Worked out anew each time: once the list names it again, or what put the doubt on it is gone, it's as sure as before.
    const doubt = left || (came ? came.doubt : w.maybeWithdrawn) || ids.some((id) => means(doubted, id, sent)) || (between.get(speaksOf(w)) ?? 0) > sent;
    more.push(doubt ? inDoubt(o) : sure(o));
  }
  return { out: more.length ? [...out.filter((o) => !older.has(o.warning.id)), ...more].sort(inOrder) : [...out], stayed, from };
}

/** Who counts as taken back before the new messages are looked at. */
export function remembered(taken: Trail["taken"], messages: readonly Message[], source: Pick<WorldSource, "lists">, named: ReadonlyMap<string, number>, at: number): { taken: Trail["taken"]; gone: Meant; doubted: Meant } {
  const replaced = new Set(messages.flatMap((m) => (m.status === "Actual" && /^(?:Cancel|Update)$/.test(m.type) ? m.about : [])));
  const read = Map.groupBy(messages, (m) => m.id.toLowerCase());
  const now: Trail["taken"] = {};
  for (const [id, t] of Object.entries(taken)) {
    // One that never came itself has no address of its own yet: it's there when it comes.
    const came = t.address !== t.by;
    // Or it's named under another address now.
    const there = (came && named.has(t.address)) || !!read.get(id)?.some((m) => m.sent <= t.sent);
    const last = there ? at : t.named;
    if (at - last > TAKEN_MS) continue;
    now[id] = { ...t, named: last };
    if (named.has(t.by)) {
      now[id].seen = at;
      continue;
    }
    // What took it back is gone from the list. A list of what holds now that names the old one all the same says that it
    // holds. One that keeps what's over says so only when the other hadn't ended when it was last seen, with the old one
    // still there: a mistake, perhaps, and looked at once. An update that was replaced in its turn has done its work.
    const looks = source.lists === "in-effect" ? there : !t.left && there && (t.until == null || t.until > t.seen);
    if (came || there) now[id].left = true;
    if (looks && (t.cancels || !(replaced.has(t.who) || t.who in taken))) now[id].doubt = true;
  }
  const of = (doubt: boolean) => new Map(Object.entries(now).flatMap(([id, t]) => (!!t.doubt === doubt ? [[id, t.sent] as const] : [])));
  return { taken: now, gone: of(false), doubted: of(true) };
}

/** When the messages that we had, or that were taken back, were sent: several under one identifier, if it was used again. */
export function sentOf(sourceId: string, before: Before | undefined, taken: Trail["taken"]): ReadonlyMap<string, ReadonlySet<number>> {
  const out = new Map<string, Set<number>>();
  const say = (id: string, sent: number) => void out.set(id, (out.get(id) ?? new Set()).add(sent));
  for (const [id, t] of Object.entries(taken)) if (t.own != null) say(id, t.own);
  for (const w of before?.warnings ?? []) for (const id of idsOf(sourceId, w)) say(id, Date.parse(w.sent));
  return out;
}

/** And with those that the new messages take back. `everyone`: also whom we never had, where the list keeps what's over. `had`: when those we had were sent (`sentOf`). */
export function takenBy(before: Trail["taken"], addressOf: ReadonlyMap<Message, string>, named: ReadonlyMap<string, number>, at: number, everyone: boolean, had: ReadonlyMap<string, ReadonlySet<number>> = new Map()): Trail["taken"] {
  const own = new Map<string, Message[]>();
  for (const m of addressOf.keys()) own.set(m.id.toLowerCase(), [...(own.get(m.id.toLowerCase()) ?? []), m]);
  const out = { ...before };
  const anew = new Set<string>();
  for (const [m, by] of addressOf) {
    if (m.status !== "Actual" || !/^(?:Cancel|Update)$/.test(m.type)) continue;
    const who = m.id.toLowerCase();
    for (const id of m.about) {
      const all = own.get(id);
      const sent = meantUntil(m, id);
      const it = all?.find((x) => x.sent <= sent);
      // It names the time of one that we had, and only a newer one is there under that identifier: it means the old one, also the next time.
      const time = m.times?.get(id);
      const old = time != null && had.get(id)?.has(time) ? time : undefined;
      if (id === who || (all ? !it && old == null : !everyone && !(id in before)) || (anew.has(id) && out[id]!.sent >= sent)) continue;
      const address = (it && addressOf.get(it)) ?? before[id]?.address ?? by;
      anew.add(id);
      const itself = it?.sent ?? old ?? before[id]?.own;
      out[id] = { sent, ...(itself != null && { own: itself }), address, named: named.has(address) ? at : (before[id]?.named ?? at), by, seen: at, who, cancels: m.type === "Cancel", until: m.until };
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => b.named - a.named).slice(0, TAKEN_MOST));
}
