/** What of a source's messages is in effect: with those that take others back, and what has ended. */
import type { Message } from "./cap";
import type { WorldSource } from "./sources";
import type { IssuerWords, WorldWarning } from "./types";

export interface Out {
  warning: WorldWarning;
  words: IssuerWords[];
}

/**
 * One without an end that can be used, from a list that also keeps what's over: so long after it was sent, or began, it
 * still shows, with its "end time unclear". Longer and Guyana's of Dec 8 would stand there for as long as the list has it.
 */
const UNCLEAR_MS = 48 * 3_600_000;

/** `messages`: all the source's list names now, and what was read of it before that these speak about. */
export function inEffect(messages: readonly Message[], source: Pick<WorldSource, "lists">, now: number): { out: Out[]; undrawn: number } {
  const gone = new Set<string>();
  const doubted = new Set<string>();
  for (const m of messages) {
    // An issuer's last word on a message counts; a test's, or a drill's, says only that something was meant for it.
    const takes = m.status === "Actual" ? (/^(?:Cancel|Update)$/.test(m.type) ? gone : m.type === "Error" ? doubted : null) : /^(?:Test|Exercise|System)$/.test(m.status) && /^(?:Cancel|Update)$/.test(m.type) ? doubted : null;
    // One that names itself, as one of China's did, takes back nothing.
    for (const id of m.about) if (id !== m.id) takes?.add(id);
  }
  const seen = new Set<string>();
  const out: Out[] = [];
  let undrawn = 0;
  for (const m of messages) {
    if (gone.has(m.id) || seen.has(m.id)) continue;
    seen.add(m.id);
    for (const w of m.warnings) {
      if (w.ends != null ? w.ends <= now : source.lists === "sent" && now - Math.max(m.sent, Date.parse(w.warning.begins ?? "") || 0) > UNCLEAR_MS) continue;
      if (w.undrawn) undrawn++;
      out.push({ warning: doubted.has(m.id) ? { ...w.warning, maybeWithdrawn: true } : w.warning, words: w.words });
    }
  }
  // Its own order, then what was said last: never by a danger we would have to weigh.
  out.sort((a, b) => (b.warning.level?.step ?? 0) - (a.warning.level?.step ?? 0) || Date.parse(b.warning.sent) - Date.parse(a.warning.sent) || (a.warning.id < b.warning.id ? -1 : 1));
  return { out, undrawn };
}
