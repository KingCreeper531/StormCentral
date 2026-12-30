/**
 * A warning that we have never vanishes because a new list could only be read in part, or because the server started anew:
 * it stays until it's over, a message that was read takes it back or stands in its place, or a list that was read whole
 * doesn't have it any more. The country counts as "partial" meanwhile, so an empty place in it is never called empty.
 */
import { decodePack } from "../../hazard-packs";
import type { Message } from "../../world/cap";
import { inOrder, UNCLEAR_MS, type Out } from "../../world/in-effect";
import type { WorldSource } from "../../world/sources";
import type { PolygonalGeometry } from "../../geo";
import type { Answered } from "./answered";

type List = Exclude<Answered, { failed: string }>;

/** What a source's last answer had. `stayed`: of those that only stay, when a list was last read that had them, epoch ms. */
export interface Before {
  out: Out[];
  at: number;
  stayed: Record<string, number>;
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
    return { out, at: l.read.readAt, stayed: l.stayed ?? {} };
  } catch {
    return undefined;
  }
}

/** `messages`: what was read of the new list. `gone`, `doubted`: whom they take back, or put a doubt on (./in-effect), by CAP's identifier in lower case. */
export function staying(before: Before, now: number, source: Pick<WorldSource, "id" | "lists">, { out, messages, gone, doubted }: { out: readonly Out[]; messages: readonly Message[]; gone: ReadonlySet<string>; doubted: ReadonlySet<string> }): Pick<Before, "out" | "stayed"> {
  const read = new Set(messages.map((m) => m.id.toLowerCase()));
  const shown = new Set(out.map((o) => o.warning.id));
  /** Of a message with several warnings each has a number behind it. */
  const idsOf = (o: Out) => {
    const full = o.warning.id.slice(source.id.length + 1).toLowerCase();
    return [full, full.replace(/#\d+$/, "")];
  };
  const known = new Set([...read, ...before.out.flatMap(idsOf)]);
  const stayed: Record<string, number> = {};
  const more: Out[] = [];
  for (const o of before.out) {
    const { warning: w } = o;
    const ids = idsOf(o);
    // Its own message was read again: what that says counts, also that it's over.
    if (shown.has(w.id) || ids.some((id) => read.has(id) || gone.has(id))) continue;
    const named = before.stayed[w.id] ?? before.at;
    if (w.ends != null ? Date.parse(w.ends) <= now : now - Math.min(named, source.lists === "sent" ? Math.max(Date.parse(w.sent), Date.parse(w.begins ?? "") || 0) : Infinity) > UNCLEAR_MS) continue;
    stayed[w.id] = named;
    // A later Update for the very same places and danger names only some we never had: maybe the ones between the two.
    const between = messages.some((m) => m.status === "Actual" && m.type === "Update" && m.sent > Date.parse(w.sent) && !m.about.some((id) => known.has(id)) && m.warnings.some(({ warning: v }) => v.danger === w.danger && v.where.join() === w.where.join()));
    more.push(ids.some((id) => doubted.has(id)) || between ? { ...o, warning: { ...w, maybeWithdrawn: true } } : o);
  }
  return { out: more.length ? [...out, ...more].sort(inOrder) : [...out], stayed };
}
