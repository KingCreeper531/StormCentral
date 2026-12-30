/**
 * Japan's warnings. Its lists name files, each the whole state of one danger at one office, and never say what is in
 * effect: that's the newest file of each office and danger. The short list goes back some ten hours, the long one a week.
 */
import { JMA_MOST, jmaDanger, jmaLevel, jmaWords, readJma, type JmaReport } from "../../world/jma";
import type { Out } from "../../world/in-effect";
import { gravity } from "../../world/order";
import type { WorldSource } from "../../world/sources";
import { AGAIN_FOR_MS, AGAIN_MOST, ROUND_MS, type Memory, type Rests, type Ask, type Got } from "./gather";
import { nameOf, together } from "./outlines";

type Feed = Extract<WorldSource["feed"], { kind: "jma" }>;
interface File {
  url: string;
  /** "20261228182531": when it came out, by UTC. */
  stamp: string;
}
export interface JapanMemory {
  /** By danger and office ("VPWW61_180000"): the last file that could be read, as warnings, */
  known: Map<string, { stamp: string; out: Out[] }>;
  /** and those named since that couldn't be had yet, the newest first. */
  waiting: Map<string, File[]>;
  /** The newest file any list named. Empty before the first. */
  seen: string;
}
/** `before`: what we had before a restart. Each stands for its office and danger until a newer file of these is read (./stay). */
export function newJapan(before: readonly Out[] = []): JapanMemory {
  const known: JapanMemory["known"] = new Map();
  for (const o of before) {
    const [, key, stamp] = /^jp:([A-Z0-9]+_\d+)_(\d{14})#\d+$/.exec(o.warning.id) ?? [];
    // Without its time: its file is read again, by what this version of the app knows. Until then it stays.
    if (key && stamp) known.set(key, { stamp: "", out: [...(known.get(key)?.out ?? []), o] });
  }
  return { known, waiting: new Map(), seen: "" };
}

/** A week of it had 3.8 MB on a quiet one. Never read as a whole, only looked through for addresses. */
const LIST_MOST = 25_000_000;
/** Its 58 offices and 7 dangers. A list that names more isn't one we know. */
const KEYS_MOST = 1_000;
const AT_ONCE = 4;

/** What a list names of the warnings, and how far back it goes. */
function look(list: string, feed: Feed): { files: Map<string, File[]>; first: string; last: string } {
  // One that was cut off, or a page in its place.
  if (!/<feed[\s>]/.test(list.slice(0, 2_000)) || !list.trimEnd().endsWith("</feed>")) throw new Error("not a list");
  const files = new Map<string, File[]>();
  let [first, last] = ["", ""];
  for (const [, url] of list.matchAll(/<id>([^<\s]{1,300})<\/id>/g)) {
    if (!url!.startsWith(feed.files)) continue;
    const [, stamp, key] = /^(\d{14})_\d+_([A-Z0-9]+_\d+)\.xml$/.exec(url!.slice(feed.files.length)) ?? [];
    if (!stamp || !key) continue;
    if (!first || stamp < first) first = stamp;
    if (stamp > last) last = stamp;
    if (/^VPWW(?:5[5-9]|6[01])_/.test(key)) files.set(key, [...(files.get(key) ?? []), { url: url!, stamp }]);
  }
  if (!first || files.size > KEYS_MOST) throw new Error("a list without files, or with too many");
  return { files, first, last };
}
const timeOf = (stamp: string) => Date.parse(stamp.replace(/^(....)(..)(..)(..)(..)(..)$/, "$1-$2-$3T$4:$5:$6Z"));

function warningsOf(report: JmaReport, key: string, stamp: string, source: WorldSource): Out[] {
  return report.warnings.map(({ name, notes, areas }, n): Out => {
    const { geometry, exact, lacking } = together("japan", areas.map((a) => a.code));
    const level = jmaLevel(name);
    const words = jmaWords({ name, notes });
    return {
      warning: {
        id: `${source.id}:${key}_${stamp}#${n + 1}`,
        source: source.id,
        danger: jmaDanger(name),
        level,
        ...(source.leadsFrom && level && level.step >= source.leadsFrom && { leads: true as const }),
        severity: "Unknown",
        urgency: "Unknown",
        certainty: "Unknown",
        asks: [],
        sent: new Date(report.sent).toISOString(),
        begins: null,
        ends: null,
        where: areas.map((a) => nameOf("japan", a.code) ?? a.name).slice(0, 200),
        area: geometry && { by: "regions", geometry, ...(lacking && { lacking }) },
        names: Object.fromEntries(words.map((w) => [w.lang, w.event])),
        url: null,
      },
      exact,
      words: words.map((w) => ({ lang: w.lang, event: w.event, headline: w.lang === "ja" ? report.title : w.event, description: [w.notes, w.lang === "ja" && report.text].filter(Boolean).join("\n\n"), instruction: null, ...(w.lang !== "ja" && { partial: true as const }) })),
    };
  });
}

export async function gatherJapan(source: WorldSource, feed: Feed, memory: JapanMemory, now: number, how: Ask, listed: number | null = null, end = Date.now() + ROUND_MS, all: Pick<Memory, "missed"> = { missed: new Set() }, rests: Rests = () => false): Promise<Got> {
  const list = async (url: string) => {
    const got = await how(url, LIST_MOST, null);
    return look(got === "same" ? "" : new TextDecoder().decode(got.body), feed);
  };
  const news = async () => {
    let named = await list(feed.url);
    // At the start, and after a pause longer than the short list: what came between is only in the long one.
    if (named.first > memory.seen) {
      const longer = await list(feed.week);
      // The long one is an hour behind: both together.
      for (const [key, files] of named.files) longer.files.set(key, [...files, ...(longer.files.get(key) ?? [])]);
      named = { ...named, files: longer.files, last: named.last > longer.last ? named.last : longer.last };
    }
    for (const [key, files] of named.files) {
      const have = memory.known.get(key)?.stamp ?? "";
      const all = new Map([...files, ...(memory.waiting.get(key) ?? [])].filter((f) => f.stamp > have).map((f) => [f.url, f]));
      if (all.size) memory.waiting.set(key, [...all.values()].sort((a, b) => (a.stamp < b.stamp ? 1 : -1)));
    }
    memory.seen = named.last;
  };
  // Between two rounds only what's still waiting is asked for.
  if (listed == null) await news();

  // At the start it's some 200 files: what isn't there at the end comes the next time.
  const until = listed != null ? Date.now() + AGAIN_FOR_MS : end;
  let came = false as boolean;
  const again = listed != null;
  const todo = [...memory.waiting.keys()].slice(0, again ? AGAIN_MOST : undefined);
  const next = async () => {
    for (let key = todo.shift(); key && Date.now() < Math.min(until, end); key = todo.shift()) {
      const files = memory.waiting.get(key)!;
      if (rests(files[0]!.url, again)) continue;
      let withdrawn = false;
      let had = true;
      for (const { url, stamp } of files) {
        const got = await how(url, JMA_MOST, null).catch(() => null);
        let report: JmaReport;
        try {
          report = readJma(new TextDecoder("utf-8", { fatal: true }).decode(got && got !== "same" ? got.body : undefined));
        } catch {
          // Its last word, and we don't have it: what was known stays, and the list counts as one with a gap. Asked for again next time.
          had = false;
          break;
        }
        if (!report.real) continue;
        if (report.withdraws) {
          withdrawn = true;
          continue;
        }
        const out = warningsOf(report, key, stamp, source);
        memory.known.set(key, { stamp, out: withdrawn ? out.map(doubted) : out });
        withdrawn = false;
        break;
      }
      if (!had) {
        // To the end of the line: the next time it's another one's turn first.
        memory.waiting.delete(key);
        memory.waiting.set(key, files);
        continue;
      }
      came = true;
      memory.waiting.delete(key);
      const before = memory.known.get(key);
      // It took back the one we had: nobody can tell from here whether it holds. The next file says.
      if (withdrawn && before) memory.known.set(key, { stamp: before.stamp, out: before.out.map(doubted) });
      const newest = files[0]!.stamp;
      if (memory.known.has(key)) memory.known.get(key)!.stamp = newest;
    }
  };
  await Promise.all(Array.from({ length: listed != null ? 1 : AT_ONCE }, next));

  const out = [...memory.known.values()].flatMap((k) => k.out);
  out.sort((a, b) => gravity(b.warning) - gravity(a.warning) || Date.parse(b.warning.sent) - Date.parse(a.warning.sent) || (a.warning.id < b.warning.id ? -1 : 1));
  const files = [...memory.waiting.values()].map((f) => f[0]!.url);
  const anew = files.some((url) => !all.missed.has(url));
  all.missed = new Set(files);
  const undrawn = out.filter((o) => !o.warning.area || o.warning.area.lacking).length;
  return { read: { readAt: listed ?? now, madeAt: null, unread: memory.waiting.size, undrawn, newestAt: timeOf(memory.seen) || null }, out, ...(files.some((url) => !rests(url, true)) && { missing: true as const }), ...(came && { came: true as const }), ...(anew && { anew: true as const }) };
}
const doubted = (o: Out): Out => ({ ...o, warning: { ...o.warning, maybeWithdrawn: true } });
