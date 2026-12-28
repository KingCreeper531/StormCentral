import { flowing } from "./alert-flowing";
import { sentencesOf } from "./warning-advice";

/**
 * What a warning says is happening, in its agency's own words: the paragraph after "* WHAT..." in the bulletins of the
 * National Weather Service, after "HAZARD..." in its storm warnings, and under "What:" or "Quoi :" in Environment
 * Canada's. Before it stand capitals about when which of several products ends, or the names of other rivers.
 */
const NWS = [/^[*•]?[^\S\n]*WHAT\.{3,}[^\S\n]*(?=\S)/m, /^[^\S\n]*HAZARD\.{3,}[^\S\n]*(?=\S)/m];
const CANADA = /^[^\S\n]*(?:What|Quoi)[^\S\n]*:[^\S\n]*\n?(?=\S)/m;
/** Its end: an empty line, or the next part ("* WHERE...", "SOURCE...", "When:") without one. */
const END = /\n[^\S\n]*\n|\n[^\S\n]*(?:[*•][^\S\n]|[A-Z][A-Z /]+\.\.\.|\p{Lu}\p{L}+[^\S\n]?:[^\S\n]*\n)/u;
/** One bulletin often speaks for several products: "For the Coastal Flood Warning, … For the High Surf Advisory, …". */
const PARTS = /(?<=[.!][^\S\n]+)(?=For the (?:[A-Z]|first |second |third ))/;

/** Where the heading's own words aren't the name of the alert. */
const CALLED: Record<string, string> = { "Rip Current Statement": "rip current risk" };

/** The sentences that say it's worse than others of its kind. */
const STRONG = /PARTICULARLY DANGEROUS SITUATION|\b(?:TORNADO|FLASH FLOOD) EMERGENCY\b|DESTRUCTIVE (?:STORM|THUNDERSTORM)S?\b/i;
const NOT_NOW = /\bno longer\b|\bnot an?\b|\bhas ended\b|\b(?:will|may|could) be issued\b/i;
/** And the shouted ones after them: "TAKE COVER NOW!" */
const SHOUTED = /^[A-Z][A-Z ,'-]+!$/;
/** A hazard that says so itself. */
const GRAVE = /deadly|life.threatening|catastrophic/i;

/** "This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW!", as the agency wrote it; "" where it says nothing of the kind. */
function strongest(text: string): string {
  for (const p of text.split(/\n\s*\n/)) {
    if (!STRONG.test(p.replace(/\s+/g, " ")) || /^\s*(?:\.\.\.|[*•])/.test(p)) continue;
    const sentences = sentencesOf(p.replace(/\s+/g, " "));
    const from = sentences.findIndex((x) => STRONG.test(x) && !NOT_NOW.test(x));
    if (from < 0) continue;
    let to = from + 1;
    while (sentences[to] && (SHOUTED.test(sentences[to]!) || STRONG.test(sentences[to]!))) to++;
    return sentences.slice(from, to).join(" ");
  }
  return "";
}

/** `rest`: the text after that paragraph, "" where what stands before it matters more (where a storm is). Null where the agency gives none. */
export function whatOf(text: string, event: string, source: string | null | undefined, tags: readonly string[] = []): { what: string; rest: string } | null {
  const canada = source === "eccc";
  if (source && source !== "nws" && !canada) return null;
  const plain = text.replace(/\r/g, "");
  const found = (canada ? [CANADA] : NWS).map((re) => re.exec(plain)).find(Boolean);
  if (!found) return null;
  const after = plain.slice(found.index + found[0].length);
  const end = after.search(END);
  const paragraph = (end < 0 ? after : after.slice(0, end)).trim();
  if (!paragraph) return null;
  // With its heading, whose length counts for where the office broke the first line.
  const parts = canada ? [paragraph] : flowing(found[0] + paragraph.replace(/\n[^\S\n]+(?![-*•])/g, " ")).slice(found[0].length).split(PARTS);
  const own = parts.filter((p) => p.startsWith("For the ") && p.slice(0, p.indexOf(",")).toLowerCase().includes(CALLED[event] ?? event.toLowerCase()));
  // Some offices send "life- threatening" on one line.
  const what = (own.length ? own : parts).map((p) => p.trim()).join(" ").replace(/(\p{L}-) (?!(?:to|and|or)\b)(?=\p{Ll})/gu, "$1");
  // "Damaging tornado." alone would play down what the same warning calls a particularly dangerous situation.
  const strong = canada ? "" : strongest(plain);
  if (!strong && !GRAVE.test(what) && tags.some((x) => x === "PDS" || / EMERGENCY$/.test(x))) return null;
  return { what: [strong, what].filter(Boolean).join(" "), rest: end < 0 || found[0].includes("HAZARD") ? "" : after.slice(end).trim() };
}
