/**
 * Keeps the channel from repeating itself.
 *
 * 1. A memory of what each kind posted (SHORTS_STATE_DIR/posted-<kind>.json,
 *    kept in the Actions cache): a video whose `repeat` matches a recent post
 *    (the same fire at the same size, the same storm at the same strength) is
 *    not made again.
 * 2. Each post looks and reads a little differently from the last one of its
 *    kind: the accent colour, the question asked before the answer, and the
 *    style of the title rotate, never the same twice in a row.
 *
 * YouTube holds back channels whose uploads look mass-produced (the same
 * template, the same words, the same numbers day after day), which is what
 * happened to this one in late October 2026.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fitTitle } from "./meta";
import type { Video } from "./video";

/** A post worth remembering: what it was about, and its news in a few words. */
export interface Repeat {
  /** What it's about: "fire:WA-123", "tropical:al182026". */
  subject: string;
  /** Its news, coarsely ("10k acres, 70s % contained"): the same fingerprint is the same news. */
  fingerprint: string;
  /** How long the same news stays a repeat, hours. */
  withinHours: number;
}

export interface Post {
  at: number;
  key: string;
  title: string;
  subject?: string;
  fingerprint?: string;
  look: number;
  question: number;
  titleStyle: number;
  layout?: number;
  /** The day it's for (post.ts shortDay), which can be over by the time it's up; posts before Dec 24, 2026 don't say. */
  day?: string;
  /** Made for another day than the one it went up on (post.ts). */
  another?: boolean;
}

export interface Memory {
  posts: Post[];
}

const KEEP = 60;

export function readMemory(dir: string, kind: string): Memory {
  const file = join(dir, `posted-${kind}.json`);
  if (!existsSync(file)) return { posts: [] };
  try {
    const m = JSON.parse(readFileSync(file, "utf8")) as Memory;
    return Array.isArray(m.posts) ? m : { posts: [] };
  } catch {
    return { posts: [] };
  }
}

export function writeMemory(dir: string, kind: string, m: Memory) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `posted-${kind}.json`), JSON.stringify({ posts: m.posts.slice(-KEEP) }, null, 1));
}

/** The recent post `v` would repeat, if any. */
export function repeatOf(v: Pick<Video, "repeat">, m: Memory, now = Date.now()): Post | null {
  const r = v.repeat;
  if (!r) return null;
  return m.posts.findLast((p) => p.subject === r.subject && p.fingerprint === r.fingerprint && now - p.at < r.withinHours * 3_600_000) ?? null;
}

// ─── Rotation ────────────────────────────────────────────────────────────────

/** A stable number from a string (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * An index in 0..n-1, varied by `seed`, that isn't one of `avoid` (the last posts' picks, most recent first) when
 * there's a choice: with 3 or more options, neither of the last two (no A-B-A), else not the last.
 */
export function rotate(n: number, avoid: number | undefined | (number | undefined)[], seed: number): number {
  if (n <= 1) return 0;
  const recent = (Array.isArray(avoid) ? avoid : [avoid]).slice(0, n >= 3 ? 2 : 1);
  const options = [...Array(n).keys()].filter((i) => !recent.includes(i));
  return options[seed % options.length]!;
}

/** How the opening hook is laid out (common.js header): left, centred, or on an accent band. */
export const HOOK_LAYOUTS = 3;

/** Accent colours (and the glow behind the map) the Shorts rotate through. */
export const LOOKS = [
  { name: "blue", accent: "#5b9cf6", glow: "#0b1a36" },
  { name: "teal", accent: "#2dd4bf", glow: "#062628" },
  { name: "amber", accent: "#f5b547", glow: "#251a07" },
  { name: "violet", accent: "#a78bfa", glow: "#1a1336" },
  { name: "rose", accent: "#fb7185", glow: "#2a0d17" },
];

/**
 * The question asked before the answer, by page (the first is the original).
 * Short enough to say in under 2 s; each must still be answered by what follows it.
 */
export const QUESTIONS: Record<string, string[]> = {
  "outlook.html": ["Is your town in it?", "Could it reach you?", "Are you in the risk area?", "Is your area on the map?"],
  "recap.html": ["So where was the worst of it?", "So where did it hit hardest?", "So what stood out?"],
  "weekly.html": ["So which day looks the worst?", "So which day should you watch?", "So when's the biggest threat?"],
  "tropical.html": ["Where is it headed?", "So where's it going next?", "What's next for it?"],
  "fire.html": ["How big is it now?", "So how big has it gotten?", "How much has burned so far?"],
  "snow.html": ["So who got the most?", "So where was it deepest?", "And the biggest total?"],
  "seasonal.html": ["And wetter or drier?", "What about rain and snow?", "And what about precipitation?"],
};

export interface Variety {
  look: number;
  question: number;
  titleStyle: number;
  layout: number;
}

/** This post's look, hook layout, question and title style: each unlike the last two posts of its kind. */
export function chooseVariety(v: Pick<Video, "key" | "template">, m: Memory, day: string): Variety {
  const recent = m.posts.slice(-2).reverse();
  const seed = hash(`${v.key}:${day}`);
  const avoid = (k: keyof Variety) => recent.map((p) => p[k]);
  return {
    look: rotate(LOOKS.length, avoid("look"), seed),
    question: rotate(QUESTIONS[v.template]?.length ?? 1, avoid("question"), seed >>> 3),
    titleStyle: rotate(TITLE_STYLES[v.template] ?? 1, avoid("titleStyle"), seed >>> 6),
    layout: rotate(HOOK_LAYOUTS, avoid("layout"), seed >>> 9),
  };
}

/** What the page and the narrator read (DATA.variety): the colours, the hook's layout and the question. */
export function varietyData(v: Pick<Video, "template">, c: Variety) {
  const look = LOOKS[c.look] ?? LOOKS[0]!;
  return { accent: look.accent, glow: look.glow, layout: c.layout, question: QUESTIONS[v.template]?.[c.question] ?? null };
}

// ─── Titles ──────────────────────────────────────────────────────────────────

/** How many title styles each page has (freshTitle). Pages not listed keep their kind's title. */
export const TITLE_STYLES: Record<string, number> = { "outlook.html": 3, "recap.html": 3, "snow.html": 3, "tropical.html": 3, "fire.html": 3, "weekly.html": 3 };

const tag = (s: string) => `${s} #shorts`;
const n = (v: number) => v.toLocaleString("en-US");
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plural = (count: number, one: string, many: string) => `${n(count)} ${count === 1 ? one : many}`;

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * A title in one of the page's styles, led by the story rather than "Snow Totals, Sun, Nov 29:".
 * Null keeps the kind's own title (pages without styles, quiet days, missing data).
 */
export function freshTitle(v: Pick<Video, "template" | "data" | "title">, style: number): string | null {
  const d = v.data as Data;
  const keep = v.title;
  switch (v.template) {
    case "outlook.html": {
      const o = d.outlook;
      if (!o?.risk || !Array.isArray(o.hook)) return null;
      const [what, where] = o.hook as [string, string];
      const place = where === "today" ? "" : ` ${where}`;
      const region = o.region ? ` ${o.region} storms` : "";
      return [
        () => fitTitle(tag(`${what}${place} today: ${o.risk} Risk`), keep),
        () => fitTitle(tag(`${o.risk} Risk today: ${lower(what)}${place}`), keep),
        () => fitTitle(tag(`Is your town in today's ${o.risk} Risk?${region}`), tag(`Is your town in today's ${o.risk} Risk?`)),
      ][style % 3]!();
    }
    case "recap.html": {
      const c = d.counts;
      if (!c) return null;
      const total = c.tornado + c.wind + c.hail;
      if (!total) return null;
      const lead = c.tornado ? plural(c.tornado, "tornado report", "tornado reports") : plural(total, "severe storm report", "severe storm reports");
      const h = (d.highlights as { label: string; value: string; place: string }[] | undefined)?.find((x) => x.label !== "Tornado reports");
      return [
        () => fitTitle(tag(`${lead} today. Where was the worst?`), keep),
        () => (h ? fitTitle(tag(`${h.label}: ${h.value} near ${h.place}, in today's storms`), tag(`${h.label}: ${h.value} in today's storms`), keep) : fitTitle(tag(`Today's storms: ${lead}`), keep)),
        () => fitTitle(tag(`Today's storms: ${lead}${c.tornado && total > c.tornado ? `, ${n(total)} severe reports in all` : ""}`), tag(`Today's storms: ${lead}`)),
      ][style % 3]!();
    }
    case "snow.html": {
      const top = d.top?.[0] as { value: string; place: string } | undefined;
      const c = d.counts;
      if (!top || !c) return null;
      const [count, what] = c.foot ? [c.foot, "a foot of snow"] : c.six ? [c.six, "6 inches of snow"] : [c.inch, "an inch of snow"];
      return [
        () => fitTitle(tag(`${top.value} of snow near ${top.place}: the biggest totals`), tag(`${top.value} of snow: the biggest totals`), keep),
        () => (count ? fitTitle(tag(`${plural(count, "place", "places")} got ${what} or more. Who got the most?`), keep) : null),
        () => fitTitle(tag(`Up to ${top.value} of snow: where it piled up most`), keep),
      ][style % 3]!();
    }
    case "tropical.html": {
      const s = d.storm;
      if (!s?.title) return null;
      const wind = s.windMph != null ? `${s.windMph} mph` : null;
      return [
        () => (wind ? fitTitle(tag(`${s.title}: ${wind} winds. Where is it headed?`), keep) : null),
        () => (s.ahead ? fitTitle(tag(`${s.title}: ${lower(s.ahead)}`), keep) : fitTitle(tag(`${s.title} is now ${/^[aeiou]/i.test(s.stage) ? "an" : "a"} ${lower(s.stage)}`), keep)),
        () => fitTitle(tag(`${s.title} latest: ${lower(s.stage)}${wind ? `, ${wind}` : ""}`), keep),
      ][style % 3]!();
    }
    case "fire.html": {
      const f = d.fire;
      if (!f?.name) return null;
      return [
        () => fitTitle(tag(f.growth ? `${f.name} grew ${n(f.growth)} acres in a day` : `${f.name} in ${f.state}: ${n(f.acres)} acres burned`), keep),
        () => fitTitle(tag(`${f.name}, ${f.state}: ${n(f.acres)} acres${f.contained != null ? `, ${f.contained}% contained` : ""}`), keep),
        () => fitTitle(tag(`How big is the ${f.name} now? ${f.state} wildfire update`), keep),
      ][style % 3]!();
    }
    case "weekly.html": {
      const days = d.days as { label: string; level: number; prob: number }[] | undefined;
      if (!days?.length) return null;
      const active = days.filter((x) => x.level > 0 || x.prob > 0).length;
      const busiest = days.reduce<(typeof days)[number] | null>((b, x) => (x.level > (b?.level ?? 0) ? x : b), null);
      if (!active || !busiest) return null;
      return [
        () => tag(`Severe storms possible on ${active} of the next ${days.length} days`),
        () => tag("Which day this week looks worst for severe storms?"),
        () => fitTitle(tag(`Severe weather week ahead: ${busiest.label} looks most active`), keep),
      ][style % 3]!();
    }
    default:
      return null;
  }
}
