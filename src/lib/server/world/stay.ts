/**
 * A warning that we have never vanishes because a new list could only be read in part, or because the server started anew:
 * it stays until it's over, a message that was read takes it back or stands in its place, or a list that was read whole
 * doesn't have it any more. The country counts as "partial" meanwhile, so an empty place in it is never called empty.
 */
import { decodePack } from "../../hazard-packs";
import { speaksOf, type Message } from "../../world/cap";
import { inOrder, UNCLEAR_MS, type Out } from "../../world/in-effect";
import type { WorldSource } from "../../world/sources";
import type { PolygonalGeometry } from "../../geo";
import type { Answered } from "./answered";

type List = Exclude<Answered, { failed: string }>;

/** In place of an address: a file in one archive with all the others (Germany's). When one of those is broken nobody can tell which it is. */
export const IN_ARCHIVE = "";

/** What is remembered of a list beside its warnings, over a restart too. */
export interface Trail {
  /** Each address the last list named, and since when it does. */
  named: Record<string, number>;
  /** The address each warning came from, by the warning's id. */
  from: Record<string, string>;
  /** Messages that were taken back or replaced, by identifier in lower case, with their address (of one that never came itself: that of what took it back). Kept for as long as the list names that, for the one that took them back may be gone or not come. */
  taken: Record<string, string>;
  /** Identifiers read lately, the last one last. Only where the list keeps what's over: there an update of one nobody knows means something. */
  known: string[];
}

/** What a source's last answer had. */
export interface Before {
  out: Out[];
  /** Its list's time. */
  at: number;
  /** Of those that only stay, when a list last named them, epoch ms. */
  stayed: Record<string, number>;
  /** Null from a list that an older version of the app kept. */
  trail: Trail | null;
}

/** The same from a list that was kept over a restart. Null for one that can't be read: then nothing stays, as at the very first start. */
export function beforeOf(l: List | null | undefined): Before | undefined {
  if (!l) return undefined;
  try {
    const shapes = new Map(decodePack(l.pack).map((a) => [a.id, a.geometry as PolygonalGeometry]));
    const out = l.warnings.map((w): Out => {
      const geometry = shapes.get(w.id);
      return { warning: { ...w, area: w.area && geometry ? { ...w.area, geometry } : null }, exact: l.exact[w.id] ?? [], words: l.words[w.id]! };
    });
    return { out, at: l.read.readAt, stayed: l.stayed ?? {}, trail: l.trail ?? null };
  } catch {
    return undefined;
  }
}

/** An empty list where there were warnings may be a fault of the service (Iceland's of Dec 29, 2026, with a snowstorm out): so long after the last one that named any, what we had stays, in doubt. */
export const EMPTY_MS = 3 * 3_600_000;
export const inDoubt = (o: Out): Out => ({ ...o, warning: { ...o.warning, maybeWithdrawn: true } });
export const notOver = ({ warning: w }: Out, now: number): boolean => w.ends == null || Date.parse(w.ends) > now;

interface Read {
  out: readonly Out[];
  /** What was read of the new list, */
  messages: readonly Message[];
  /** whom they take back, or put a doubt on (./in-effect), by CAP's identifier in lower case, */
  gone: ReadonlySet<string>;
  doubted: ReadonlySet<string>;
  /** the list's time, */
  at: number;
  /** the addresses it names, and since when, */
  named: ReadonlyMap<string, number>;
  /** and those of them that couldn't be read. */
  gaps: readonly string[];
}

export function staying(before: Before, now: number, source: Pick<WorldSource, "id" | "lists">, { out, messages, gone, doubted, at, named, gaps }: Read): Pick<Before, "out" | "stayed"> & Pick<Trail, "from"> {
  const read = new Set(messages.map((m) => m.id.toLowerCase()));
  const shown = new Set(out.map((o) => o.warning.id));
  /** Of a message with several warnings each has a number behind it. */
  const idsOf = (o: Out) => {
    const full = o.warning.id.slice(source.id.length + 1).toLowerCase();
    return [full, full.replace(/#\d+$/, "")];
  };
  const known = new Set([...(before.trail?.known ?? []), ...Object.keys(before.trail?.taken ?? {}), ...read, ...before.out.flatMap(idsOf)]);
  // A later update or cancellation for the very same places and danger names only some we never had: maybe the ones between
  // the two. In a list of what holds now an update's old references are the rule, so there only a cancellation (./in-effect).
  const between = new Map<string, number>();
  for (const m of messages) {
    if (m.status !== "Actual" || !(m.type === "Cancel" || (m.type === "Update" && source.lists === "sent")) || m.about.some((id) => known.has(id))) continue;
    for (const of of m.speaks) between.set(of, Math.max(between.get(of) ?? 0, m.sent));
  }
  const newestGap = Math.max(-Infinity, ...gaps.map((g) => named.get(g) ?? at));
  const stayed: Record<string, number> = {};
  const from: Record<string, string> = {};
  const more: Out[] = [];
  for (const o of before.out) {
    const { warning: w } = o;
    const ids = idsOf(o);
    // Its own message was read again: what that says counts, also that it's over.
    if (shown.has(w.id) || ids.some((id) => read.has(id) || gone.has(id))) continue;
    const address = before.trail?.from[w.id];
    const still = address != null && named.has(address);
    const last = still ? at : (before.stayed[w.id] ?? before.at);
    const since = source.lists === "sent" ? Math.min(last, Math.max(Date.parse(w.sent), Date.parse(w.begins ?? "") || 0)) : last;
    if (w.ends != null ? Date.parse(w.ends) <= now : now - since > UNCLEAR_MS) continue;
    // A list of what holds now doesn't name it any more. Only one that came into the list since can stand in its place: else it was withdrawn.
    const left = source.lists === "in-effect" && address != null && !still;
    if (left && address !== IN_ARCHIVE && newestGap <= last) continue;
    stayed[w.id] = last;
    if (address != null) from[w.id] = address;
    more.push(left || ids.some((id) => doubted.has(id)) || (between.get(speaksOf(w)) ?? 0) > Date.parse(w.sent) ? inDoubt(o) : o);
  }
  return { out: more.length ? [...out, ...more].sort(inOrder) : [...out], stayed, from };
}
