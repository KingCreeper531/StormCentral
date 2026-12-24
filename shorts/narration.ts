/**
 * What the narrator says in each Short: lines ("cues") timed to the scenes of
 * its page, written from the same DATA the page draws, so the voice matches
 * the screen. The end card stays silent. voice.ts speaks and mixes them.
 */
import { QUESTIONS } from "./variety";
import type { Video } from "./video";

export interface Cue {
  /** When the line should start, in seconds (pushed later if the one before runs long). */
  at: number;
  text: string;
  /** The plain line, when `text` is the AI narrator's rewrite of it (script.ts). */
  plain?: string;
}

export const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "D.C.", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

/** "the Southern Plains" or "the Ohio Valley", but "Arizona" and "South Texas": a region ending in a state's name takes no "the". */
export function forRegion(region: string): string {
  const r = region.toLowerCase();
  return Object.values(STATE_NAMES).some((n) => r === n.toLowerCase() || r.endsWith(` ${n.toLowerCase()}`)) ? region : `the ${region}`;
}
const DAYS: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const POINTS: Record<string, string> = { N: "north", E: "east", S: "south", W: "west" };
/** "NNW" → "north-northwest". */
const compassWords = (dir: string) => {
  const w = (d: string) => [...d].map((c) => POINTS[c]).join("");
  return dir.length === 3 ? `${w(dir[0]!)}-${w(dir.slice(1))}` : w(dir);
};

/** Text as it should be read aloud: units, state codes, short day names and compass points spelled out. */
export function spoken(s: string): string {
  return s
    .replace(/\b(\d+(?:\.\d+)?)(?:"| in\b(?=[,.;]|$))/g, (_, n: string) => `${n} ${Number(n) === 1 ? "inch" : "inches"}`)
    .replace(/\bmph\b/g, "miles per hour")
    .replace(/\bdBZ\b/g, "D B Z")
    .replace(/(\d)%/g, "$1 percent")
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b\.?/g, (d: string) => DAYS[d.replace(".", "")]!)
    .replace(/\b([NSEW]{1,3})(?= at \d)/g, (dir: string) => compassWords(dir))
    .replace(/\b[A-Z]{2}\b/g, (code) => STATE_NAMES[code] ?? code)
    // Read out, these signs are a "slash" and a "dash": "southern/central Plains", "60-80 mph".
    .replace(/\band\/or\b/gi, "or")
    .replace(/([a-z])\/(?=[a-z])/gi, "$1 and ")
    .replace(/(\d)[-–](?=\d)/g, "$1 to ")
    .replace(/\s+/g, " ")
    .trim();
}

/** How long a line is to the ear, in letters: a digit is a word or most of one. */
export const lettersOf = (text: string) => text.replace(/\d/g, "00000").length;
/** About how long a line takes to read, seconds, with a little to spare (the voices take 0.042 to 0.085 a letter, most of them 0.059). */
export const readSeconds = (text: string) => lettersOf(spoken(text)) * 0.06;
/** Each line at its time, or once the one before it has been read, whichever is later. */
function inTurn(cues: Cue[]): Cue[] {
  let free = 0;
  return cues.map((c) => {
    const at = Math.max(c.at, Math.round(free * 10) / 10);
    free = at + readSeconds(c.text) + 0.4;
    return { ...c, at };
  });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const join = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/**
 * The first sentences of SPC's summary that fit in about six seconds of speech. The first one is always read whole,
 * however long: ended at a comma, June 10, 2026's would have kept the hail and lost the tornadoes. The page waits for it.
 */
function firstSentences(s: string, room = 150) {
  let out = "";
  for (const x of s.match(/[^.!?]+[.!?]+/g) ?? [s]) {
    if (out && (out + x).length > room) break;
    out += x;
  }
  return out.trim();
}

type Fc = { features: { properties: { LABEL?: string } }[] };
const maxProb = (fc: Fc) => Math.round(Math.max(0, ...fc.features.map((f) => Number(f.properties.LABEL)).filter((n) => !Number.isNaN(n))) * 100);

interface OutlookData { outlook: { risk: string | null; level: number; region: string; summary: string; date: string }; torn: Fc; wind: Fc; hail: Fc }
interface RecapData { date: string; counts: { tornado: number; wind: number; hail: number }; highlights: { label: string; value: string; place: string }[] }
type WeekDay = { short: string; code: string | null; prob: number; level: number; risk: string };
interface WeeklyData { days: WeekDay[] }
interface TropicalData {
  storm: { title: string; stage: string; windMph: number | null; moving: string | null; ahead: string | null; forecast: { stage: string; windMph: number | null; when: string }[] };
}

// Timings follow the pages: outlook.html, recap.html, weekly.html, tropical.html, seasonal.html and snow.html.
// Every Short opens on its hook (the story in one line, from the data), and most ask a question before the answer.

const an = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** The outlook's hook, on screen (two lines; kinds/outlook.ts puts them in DATA) and spoken. */
export function outlookHook(o: { risk: string | null; level: number; region: string }, tornado: number) {
  if (!o.risk) return { lines: ["No severe storms", "expected today"], spoken: "No severe storms are expected anywhere in the U.S. today." };
  const what = tornado >= 5 ? "Tornadoes" : "Severe storms";
  const where = o.region ? `in ${forRegion(o.region)}` : "";
  return {
    lines: [`${what} possible`, where || "today"],
    spoken: `${what} are possible today${where ? ` ${where}` : ""}. It's ${an(o.risk)} ${o.risk} Risk, level ${o.level} of 5.`,
  };
}

/** How long outlook.html shows SPC's summary (kinds/outlook.ts hands it over): 9.4 s, or until the narrator has read it. */
export const summarySeconds = (summary: string) => Math.max(9.4, 0.4 + readSeconds(firstSentences(summary)) + 0.5);

/** outlook.html: the hook over the risk 0-7.6 s, "Is your town in it?" 7.6, the hazards from 9.4 (3.2 s each), the summary. */
function outlook(d: OutlookData): Cue[] {
  const o = d.outlook;
  const [torn, wind, hail] = [maxProb(d.torn), maxProb(d.wind), maxProb(d.hail)];
  const HZ0 = 9.4, EACH = 3.2;
  if (!o.risk) return [{ at: 0.2, text: outlookHook(o, torn).spoken }, { at: HZ0 + 3 * EACH + 0.4, text: firstSentences(o.summary) }];
  return [
    { at: 0.2, text: outlookHook(o, torn).spoken },
    { at: 7.7, text: "Is your town in it?" },
    { at: HZ0 + 0.2, text: torn ? `The tornado threat peaks at ${torn} percent.` : "Tornadoes aren't expected." },
    { at: HZ0 + EACH + 0.2, text: wind ? `Damaging winds, up to ${wind} percent.` : "Damaging winds aren't expected." },
    { at: HZ0 + 2 * EACH + 0.2, text: hail ? `And large hail, up to ${hail} percent.` : "And large hail isn't expected." },
    { at: HZ0 + 3 * EACH + 0.5, text: firstSentences(o.summary) },
  ];
}

/** recap.html: the hook, the reports playing out 1-11.6 s, "So where was the worst of it?" at 11.8, the highlights from 13.6 s (4.6 s each). */
function recap(d: RecapData): Cue[] {
  const c = d.counts;
  const total = c.tornado + c.wind + c.hail;
  // The hook names the tornado reports; the second line, the rest.
  const kinds = [
    c.wind && plural(c.wind, "damaging wind report", "damaging wind reports"),
    c.hail && plural(c.hail, "large hail report", "large hail reports"),
  ].filter((x): x is string => !!x);
  const hl = d.highlights;
  const HL0 = 13.6, EACH = 4.6;
  const hook = !total
    ? "No severe weather reports came in today."
    : c.tornado
      ? `${plural(c.tornado, "tornado report", "tornado reports")} came in today${total > c.tornado ? `, and ${plural(total, "severe weather report", "severe weather reports")} in all` : ""}.`
      : `${plural(total, "severe weather report", "severe weather reports")} came in today.`;
  return [
    { at: 0.2, text: hook },
    ...(kinds.length > (c.tornado ? 0 : 1) ? [{ at: 5.8, text: `${c.tornado ? "Plus " : ""}${join(kinds)}.` }] : []),
    ...(hl.length ? [{ at: 11.9, text: "So where was the worst of it?" }] : []),
    ...hl.map((h, i) => ({
      at: HL0 + 0.1 + i * EACH,
      text: h.label === "Tornado reports" ? `Tornado reports came from ${h.place}.` : `${h.label}: ${h.value}, near ${h.place}.`,
    })),
  ];
}

/** weekly.html: the hook, one day every 2.3 s from 3.8 s, "So which day looks the worst?", the most active day. */
function weekly(d: WeeklyData): Cue[] {
  const days = d.days;
  const DAY0 = 3.8, EACH = 2.3, Q0 = DAY0 + days.length * EACH + 0.1;
  const busiest = days.reduce<WeekDay | null>((b, x) => (x.level > (b?.level ?? 0) ? x : b), null);
  const SUM0 = busiest ? Q0 + 1.8 : Q0 + 0.1;
  const active = days.filter((x) => x.level > 0 || x.prob > 0).length;
  const name = (x: WeekDay) => DAYS[x.short] ?? x.short;
  const risk = (x: WeekDay) => (x.code ? x.risk.replace(/ \(\d of 5\)/, "") : x.prob ? `a ${x.prob} percent chance` : "quiet");
  return [
    { at: 0.2, text: active ? `Severe storms are possible on ${active} of the next ${days.length} days.` : `No severe storms are in the outlook for the next ${days.length} days.` },
    ...days.map((x, i) => ({ at: DAY0 + i * EACH + 0.1, text: `${name(x)}, ${risk(x)}.` })),
    ...(busiest ? [{ at: Q0 + 0.1, text: "So which day looks the worst?" }] : []),
    { at: SUM0 + 0.2, text: busiest ? `${name(busiest)}, with ${busiest.code ? `${an(risk(busiest))} ${risk(busiest)}` : risk(busiest)}.` : "Overall, it looks like a quiet week." },
  ];
}

/** tropical.html (its scenes run 4.3 s ahead of the clock): the hook, "Where is it headed?" at 10.6, the forecast from 12.4. */
function tropical(d: TropicalData): Cue[] {
  const s = d.storm;
  const fc = s.forecast;
  const last = fc.at(-1);
  const a = (stage: string) => `${an(stage)} ${stage.replace(/^(Tropical|Subtropical|Post-tropical)/, (w) => w.toLowerCase())}`;
  const FC0 = 12.4;
  return [
    { at: 0.2, text: s.windMph != null ? `${s.title}: ${a(s.stage)}, with ${s.windMph} mph winds.` : `${s.title} is ${a(s.stage)}.` },
    ...(s.moving ? [{ at: 5.0, text: `It's moving ${s.moving}.` }] : []),
    ...(s.ahead ? [{ at: 8.0, text: `${s.ahead}.` }] : []),
    ...(fc.length ? [{ at: FC0 - 1.7, text: "Where is it headed?" }] : []),
    ...(last?.stage ? [{ at: FC0 + 0.1, text: `By ${last.when}, it's forecast to be ${a(last.stage)}${last.windMph != null ? ` with ${last.windMph} mph winds` : ""}.` }] : []),
  ];
}

// Each page's DATA, as its kind builds it.
interface FireData {
  count: number;
  fire: { name: string; state: string; acres: number; contained: number | null; growth: number | null; personnel: number | null; days: number | null };
}

/** fire.html: the hook, the count from 3.7 s, "How big is it now?" at 6.5, the numbers from 8, each once the line before it has been read. */
function fire(d: FireData): Cue[] {
  const f = d.fire;
  const n = (x: number) => x.toLocaleString("en-US");
  const STATS = 8.0;
  const hook = f.growth
    ? `The ${f.name} in ${f.state} grew by ${n(f.growth)} acres since yesterday.`
    : f.contained != null
      ? `The ${f.name} in ${f.state} is ${f.contained} percent contained${f.days != null ? `, ${f.days} days in` : ""}.`
      : `The ${f.name} is burning in ${f.state}.`;
  const later = [
    f.days != null && f.growth ? `It has been burning for ${f.days} days.` : null,
    f.personnel ? `About ${n(f.personnel)} firefighters and support crew are working on it.` : null,
  ].filter((x): x is string => !!x);
  return inTurn([
    { at: 0.2, text: hook },
    { at: 3.7, text: d.count === 1 ? "It's the only large wildfire burning in the U.S. right now." : `It's one of ${d.count} large wildfires burning in the U.S. right now.` },
    { at: 6.5, text: "How big is it now?" },
    { at: STATS + 0.1, text: `${n(f.acres)} acres${f.contained != null && f.growth ? `, ${f.contained} percent contained` : ""}.` },
    ...later.map((text, i) => ({ at: STATS + 3.6 + i * 3.6, text })),
    { at: STATS + 3.6 + later.length * 3.6, text: "If you're nearby, follow evacuation orders from local officials." },
  ]);
}

/** When fire.html asks its question, shows the numbers and ends: with the lines above (kinds/fire.ts hands them over). */
export function fireTiming(d: FireData) {
  const cues = fire(d);
  const last = cues.at(-1)!;
  const [question, stats] = [cues[2]!.at - 0.1, cues[3]!.at - 0.1];
  return { question, stats, end: Math.max(stats + 14.6, last.at + readSeconds(last.text) + 0.5) };
}

interface BreakingData {
  lines: { intro: string; situation: string | null; until: string | null; safety: string };
  timing: { situation: number; until: number; safety: number };
}

/** Breaking news (kinds/breaking.ts writes the lines from the alert's facts and times the scenes to them). */
function breaking(d: BreakingData): Cue[] {
  const { lines: l, timing: t } = d;
  return [
    { at: 0.4, text: l.intro },
    ...(l.situation ? [{ at: t.situation, text: l.situation }] : []),
    ...(l.until ? [{ at: t.until, text: l.until }] : []),
    { at: t.safety, text: l.safety },
  ];
}

interface LessonData {
  beats: { start: number; say: string }[];
}

/** Radar School: each beat's line as it comes on screen (kinds/lesson.ts times the beats to them). */
function lesson(d: LessonData): Cue[] {
  return d.beats.map((b) => ({ at: b.start + 0.3, text: b.say }));
}

interface SeasonalData {
  season: { name: string | null; spoken: string };
  temp: { lines: string[] };
  prcp: { lines: string[] };
}

/** seasonal.html: "Warmer or colder?" over the temperature map from 0, "And wetter or drier?" at 18.5, precipitation from 20.3, the note at 27.1. */
function seasonal(d: SeasonalData): Cue[] {
  const s = d.season;
  // P0 = 20.3 (precipitation), S0 = 27.1 (the note), as on the page. Precipitation's second line stays on screen only.
  return [
    { at: 0.2, text: `Will ${s.name ? `this ${s.name.toLowerCase()}` : "the next three months"} be warmer or colder than normal? Here are NOAA's odds.` },
    { at: 4.6, text: d.temp.lines[0] ?? "" },
    { at: 12.2, text: d.temp.lines[1] ?? "" },
    { at: 18.6, text: "And wetter or drier?" },
    { at: 20.5, text: d.prcp.lines[0] ?? "" },
    { at: 27.3, text: "These are odds, not amounts." },
  ];
}

interface ReviewData {
  beats: { start: number; say: string }[];
}

/** The week in review: each beat's line as it comes on screen (kinds/review.ts times the beats to them). */
function review(d: ReviewData): Cue[] {
  return d.beats.map((b) => ({ at: b.start + 0.3, text: b.say }));
}

interface SnowData {
  date: string;
  counts: { total: number; inch: number; six: number; foot: number };
  top: { value: string; inches: number; place: string }[];
  topStates: string[];
}

/** Snow totals (snow.html: the hook, the map filling in 0.4-7.6 s, "So who got the most?" at 7.8, the biggest totals from 9.8 s). */
function snow(d: SnowData): Cue[] {
  const c = d.counts;
  const inches = (v: number) => `${Math.round(v * 10) / 10} ${v === 1 ? "inch" : "inches"}`;
  const [first, ...rest] = d.top;
  const next = rest.slice(0, 2);
  const TOP0 = 9.8;
  const [n, what] = c.foot ? [c.foot, "a foot of snow"] : c.six ? [c.six, "6 inches of snow"] : c.inch ? [c.inch, "an inch of snow"] : [c.total, null];
  return [
    { at: 0.2, text: what ? `${plural(n, "place", "places")} got ${what} or more in the past 24 hours.` : `${plural(n, "place", "places")} reported snow in the past 24 hours.` },
    ...(c.foot && c.six > c.foot ? [{ at: 4.2, text: `${c.six} got 6 inches or more.` }] : c.six && c.inch > c.six ? [{ at: 4.2, text: `${c.inch} got an inch or more.` }] : []),
    ...(first ? [{ at: 7.9, text: "So who got the most?" }, { at: TOP0 + 0.2, text: `${inches(first.inches)}, near ${first.place}.` }] : []),
    ...(next.length ? [{ at: TOP0 + 3.4, text: `Then ${join(next.map((r) => `${inches(r.inches)} near ${r.place}`))}.` }] : []),
  ];
}

interface HistoryData {
  agoSpoken: string;
  reveal: string | null;
  lines: { hook: string; loop: string; reveal?: string; facts: string[] };
}

/** On This Day (history.html: the hook to 3.2 s, the loop to 15, the question, the answer from 19, the facts from 28.5, 4.6 s each). */
function history(d: HistoryData): Cue[] {
  const facts = d.lines.facts.map((text, i) => ({ at: 28.7 + i * 4.6, text }));
  return [
    { at: 0.2, text: `${d.agoSpoken}, ${d.lines.hook}` },
    { at: 3.6, text: d.lines.loop },
    { at: 15.1, text: "Can you spot the tornado?" },
    ...(d.reveal && d.lines.reveal ? [{ at: 19.3, text: d.lines.reveal }] : []),
    ...facts,
  ];
}

const BY_TEMPLATE: Record<string, (d: never) => Cue[]> = {
  "breaking.html": breaking,
  "lesson.html": lesson,
  "fire.html": fire,
  "history.html": history,
  "outlook.html": outlook,
  "recap.html": recap,
  "review.html": review,
  "seasonal.html": seasonal,
  "snow.html": snow,
  "weekly.html": weekly,
  "tropical.html": tropical,
};

/** The narration for a Short, ready to speak (empty when its page has none). */
export function narration(v: Pick<Video, "template" | "data">): Cue[] {
  const make = BY_TEMPLATE[v.template];
  if (!make) return [];
  // The question rotates (variety.ts): the narrator asks the one on screen.
  const asked = (v.data as { variety?: { question?: string | null } }).variety?.question;
  const original = QUESTIONS[v.template]?.[0];
  return make(v.data as never)
    .map((c) => ({ at: c.at, text: spoken(asked && c.text === original ? asked : c.text) }))
    .filter((c) => c.text);
}
