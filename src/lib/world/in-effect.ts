/** What of a source's messages is in effect: with those that take others back, and what has ended. */
import type { Message } from "./cap";
import { gravity } from "./order";
import { shareIn, type Exact } from "./shape";
import type { WorldSource } from "./sources";
import type { IssuerWords, WorldWarning } from "./types";

export interface Out {
  warning: WorldWarning;
  exact: Exact;
  words: IssuerWords[];
}

/**
 * One without an end that can be used, from a list that also keeps what's over: so long after it was sent, or began, it
 * still shows, with its "end time unclear". Longer and Guyana's of Dec 8 would stand there for as long as the list has it. From then on the list counts as one we don't know all of, unless the service spoke of the same again (`spokeAgain`).
 */
export const UNCLEAR_MS = 48 * 3_600_000;
/** So much of an area is "part of it". Less can be two outlines of the same border that don't quite meet. */
const SHARED = 0.05;

/** Its own order (./order), then what was said last: never by a danger we would have to weigh. */
export const inOrder = (a: Out, b: Out): number => gravity(b.warning) - gravity(a.warning) || Date.parse(b.warning.sent) - Date.parse(a.warning.sent) || (a.warning.id < b.warning.id ? -1 : 1);

const low = (m: Message) => m.id.toLowerCase();

/** Messages by identifier in lower case, each with the time that whoever speaks of it was sent. Only what was sent no later than that is meant: Norway's identifiers could come a second time, for a new warning after a cancelled one. */
export type Meant = ReadonlyMap<string, number>;
/** What a message means by `id`: what was sent no later than itself, or the very one whose time it gives, whatever its own clock says. */
export const until = (m: Message, id: string): number => Math.max(m.sent, m.times?.get(id) ?? -Infinity);
/** By identifier in lower case, of several under one the last word: also a cancellation, which warns of nothing. */
export function newestOf(messages: Iterable<Message>): Map<string, Message> {
  const out = new Map<string, Message>();
  for (const m of messages) if (m.status === "Actual" && /^(?:Alert|Update|Cancel)$/.test(m.type) && !((out.get(low(m))?.sent ?? -Infinity) >= m.sent)) out.set(low(m), m);
  return out;
}
/** What the last word under a warning's own identifier does to it. One that warns of nothing any more ends it, but only in the places it names. */
export const endsWith = (last: Message, w: Pick<WorldWarning, "where">): "whole" | "in part" => (last.warnings.length || !last.places?.size || w.where.every((p) => last.places!.has(p)) ? "whole" : "in part");
export const means = (of: Meant, id: string, sent: number): boolean => sent <= (of.get(id) ?? -Infinity);

/** What is remembered of a source beyond what its list has now: `taken` back, or `doubted`, by a message that isn't there any more, and all identifiers that were ever `known`. */
export interface Remembered {
  taken: Meant;
  doubted: Meant;
  known: ReadonlySet<string>;
  /** When those we had, or that were taken back, had been sent themselves, where that's known. */
  sent: ReadonlyMap<string, ReadonlySet<number>>;
}

/** `messages`: all the source's list names now, and what was read of it before that these speak about. */
export function inEffect(messages: readonly Message[], source: Pick<WorldSource, "lists">, now: number, before?: Remembered): { out: Out[]; undrawn: number; /** Left out though nobody said that they're over, nor spoke of the same again. */ lapsed: number; /** Taken back or replaced, and put in doubt. */ gone: Meant; doubted: Meant } {
  const gone = new Map(before?.taken);
  const doubted = new Map(before?.doubted);
  const say = (of: Map<string, number> | null, id: string, sent: number) => void of?.set(id, Math.max(sent, of.get(id) ?? -Infinity));
  for (const m of messages) {
    // An issuer's last word on a message counts; a test's, or a drill's, says only that something was meant for it.
    const takes = m.status === "Actual" ? (/^(?:Cancel|Update)$/.test(m.type) ? gone : m.type === "Error" ? doubted : null) : /^(?:Test|Exercise|System)$/.test(m.status) && /^(?:Cancel|Update)$/.test(m.type) ? doubted : null;
    // One that names itself, as one of China's did, takes back nothing.
    for (const id of m.about) if (id !== low(m)) say(takes, id, until(m, id));
  }
  // One that was sent after the message that takes its identifier back is a new one, if that message means another: one we
  // have seen, by its time. Else a clock may be wrong, and nobody can tell.
  const own = Map.groupBy(messages, low);
  for (const m of messages) {
    if (m.status !== "Actual" || !/^(?:Cancel|Update)$/.test(m.type)) continue;
    for (const id of m.about) {
      const later = id === low(m) ? undefined : own.get(id)?.filter((o) => o.sent > until(m, id));
      if (!later?.length) continue;
      const time = m.times?.get(id);
      const another = time != null && (before?.sent.get(id)?.has(time) || own.get(id)!.some((o) => o.sent === time));
      if (!another) for (const o of later) say(doubted, id, o.sent);
    }
  }
  // One that takes back a message nobody knows, though an older one of its very subject is there: a mistake in the
  // reference, most likely. In a list of what holds now an Update's old references are the rule, so there only a Cancel.
  const known = new Set(messages.map(low));
  for (const m of messages) {
    if (m.status !== "Actual" || !(m.type === "Cancel" || (m.type === "Update" && source.lists === "sent")) || m.about.some((id) => known.has(id) || before?.known.has(id))) continue;
    for (const o of messages) if (o !== m && o.sent <= m.sent && o.subject && o.subject === m.subject) say(doubted, low(o), m.sent);
  }
  // The service has spoken again, later, of the same kind of weather in part of the same area, with an end that can be
  // used, whether that is still to come or past, but after the old one's beginning: it doesn't mean the old one any more. That's assumed, not said, so it
  // only tells whether the list is whole, and never takes one from the map sooner. What can't be compared stays unknown.
  const spokeAgain = (m: Message, w: Message["warnings"][number]) =>
    messages.some((o) => o.sent > m.sent && !means(gone, low(o), o.sent) && !means(doubted, low(o), o.sent) && o.warnings.some((v) => v.ends != null && v.ends > (Date.parse(w.warning.begins ?? "") || 0) && w.kind && v.kind === w.kind && v.warning.danger === w.warning.danger && shareIn(w.exact, v.exact) >= SHARED));
  // Of two under one identifier the later one is the new message.
  const newest = newestOf(messages);
  const out: Out[] = [];
  let undrawn = 0;
  let lapsed = 0;
  for (const m of messages) {
    const last = newest.get(low(m));
    if (!last || means(gone, low(m), m.sent)) continue;
    for (const w of m.warnings) {
      if (last !== m && endsWith(last, w.warning) === "whole") continue;
      if (w.ends != null && w.ends <= now) continue;
      if (w.ends == null && source.lists === "sent" && now - Math.max(m.sent, Date.parse(w.warning.begins ?? "") || 0) > UNCLEAR_MS) {
        if (!spokeAgain(m, w)) lapsed++;
        continue;
      }
      if (w.undrawn) undrawn++;
      out.push({ warning: last !== m || means(doubted, low(m), m.sent) ? { ...w.warning, maybeWithdrawn: true } : w.warning, exact: w.exact, words: w.words });
    }
  }
  out.sort(inOrder);
  return { out, undrawn, lapsed, gone, doubted };
}
