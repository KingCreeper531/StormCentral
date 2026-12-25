/**
 * Which river a flood warning is about, how bad it gets and when it's highest, from the bulletin's own lines:
 *
 *   * WHAT...Moderate flooding is occurring and major flooding is forecast.
 *   * WHERE...Passaic River at Pine Brook.
 *   - Forecast...The river is expected to rise to a crest of 21.1 feet early tomorrow afternoon.
 *
 * The gauge's line for machines ("/PINN4.3.ER.…/") says the same, but the live list comes without it. Tried on the 142
 * warnings of December 25, 2026 and on bulletins of 32 offices since 2023 beside that line. What can't be read for sure
 * stays unsaid, and the warning keeps its plain name.
 *
 * Not in any page's first load: `floodPart` (lib/flood-part) brings it with the first flood warning. Free of Intl and
 * the DOM, for the notifications' engine. Android: Rivers.java, held to the same answers by river-checks.json.
 */
import type { WeatherAlert } from "./api/types";
import type { Translator } from "./i18n/core";

type Bulletin = Pick<WeatherAlert, "event" | "description" | "sent">;

export interface River {
  /** "Passaic River" */
  river: string;
  /** How the place lies ("at", "near", "above", "below") and its name; null where that isn't one ("near Cocoa 9w"). */
  spot: { how: "at" | "near" | "above" | "below"; place: string } | null;
}

export interface Flood {
  /** 1 minor, 2 moderate, 3 major: the worst that's there or forecast. */
  level: 1 | 2 | 3;
  /** What's there already, 0 for none. */
  now: 0 | 1 | 2 | 3;
  /** What the water does next, where the forecast says so. */
  goes: "up" | "down" | null;
  /** When it's highest. */
  crest: Crest | null;
  /** How high that is, in feet as the bulletin has it. */
  top: string | null;
}
interface Crest {
  /** The day in the bulletin's own zone, as days since 1970, and the part of it. */
  day: number;
  part: "early" | "morning" | "noon" | "afternoon" | "evening" | "midnight" | "night";
}

const DAY = 86_400_000;
const line = (text: string, start: RegExp) => {
  const m = start.exec(text);
  return m ? text.slice(m.index + m[0].length).split(/ \* | - (?=[A-Z])/, 1)[0]!.trim() : "";
};
const flat = (a: Bulletin) => (a.event === "Flood Warning" ? a.description.replace(/\s+/g, " ") : "");

/** A name as people write it: letters, "St.", "O'Leno", "Dover-Foxcroft"; no numbers, no codes. */
const NAME = /^[A-Z][A-Za-z.'’-]*(?: (?:[A-Z][A-Za-z.'’-]*|of|the|de|la|du|at|and|Dam))*$/;
const WATER = "(?:River|Creek|Brook|Bayou|Kill|Run|Fork|Branch|Stream|Slough|Wash|Canal|Lake|Ditch|Drain|Bay)";
const RIVER = new RegExp(`^(?:the )?([A-Z][\\w.'’ -]*?\\b(?:${WATER}|Creek|River)(?: [A-Z][a-z]+ Fork)?|Beaver Kill) ([Aa]t|[Nn]ear|[Aa]bove|[Bb]elow) (.+)$`);
const MAX_PLACE = 32;

/** The one river (and gauge) it's about; null where there are several, or it can't be told for sure. */
export function riverOf(a: Bulletin): River | null {
  const text = flat(a);
  if (!text) return null;
  // Without a gauge the river stands with what happens: "Flooding caused by excessive rainfall continues along the Manasquan River at Allenwood."
  const along = /\bflooding\b[^.]*\balong (?:the )?([^.]+)\.(?: |$)/i.exec(line(text, /\* WHAT\.\.\./));
  const where = (along?.[1] ?? line(text, /\* WHERE\.\.\./)).split(/,? or from /, 1)[0]!.replace(/\s*\([^)]*\)/g, "").replace(/\s*\.+$/, "").trim();
  const m = RIVER.exec(where);
  if (!m || /\.\.\.|,|;/.test(where)) return null;
  const river = m[1]!.trim();
  if (river.length > 40 || !NAME.test(river)) return null;
  // "near Above Lake Harney", "at at Grove Bridge Rd"
  const [, again, rest] = /^(at|near|above|below) (.+)$/i.exec(m[3]!) ?? [];
  const how = (again ?? m[2]!).toLowerCase() as NonNullable<River["spot"]>["how"];
  const place = rest ?? m[3]!;
  return { river, spot: place.length <= MAX_PLACE && NAME.test(place) && !/ (?:Below|Above|Near|At) | (?:at|and) /.test(place) ? { how, place } : null };
}

/** Its own gauge's line: "At 4:30 AM EST Friday the stage was 20.0 feet." */
const STAGE = /- At (\d{1,2})(?::(\d\d))? ([AP])M ([A-Z]{3,4}) ([A-Z][a-z]+day),? the stage was (-?\d+(?:\.\d+)?) feet\b/g;
/** The hours from UTC of the letters bulletins have ("9:45 PM MDT" also stands in one sent by Central time). */
const ZONES: Record<string, number> = { AST: -4, EDT: -4, EST: -5, CDT: -5, CST: -6, MDT: -6, MST: -7, PDT: -7, PST: -8, AKDT: -8, AKST: -9, HST: -10, CHST: 10, SST: -11 };
/** What stands there once; null where a text of several gauges has it more often. */
const only = (text: string, re: RegExp) => {
  const all = [...text.matchAll(re)];
  return all.length === 1 ? all[0]! : null;
};

const STEPS = { minor: 1, moderate: 2, major: 3, record: 3 } as const;
const worst = (s: string) => Math.max(0, ...(s.match(/\b(minor|moderate|major|record)(?=(?: to (?:minor|moderate|major|record))? flooding\b)|\bto (minor|moderate|major|record) flooding\b/gi) ?? []).map((m) => STEPS[/minor|moderate|major|record/i.exec(m)![0].toLowerCase() as keyof typeof STEPS]));

/** How bad it is and gets, in the weather service's own steps; null where its WHAT line doesn't say. */
export function floodOf(a: Bulletin): Flood | null {
  const text = flat(a);
  const what = line(text, /\* WHAT\.\.\./).replace(/\. This approaches.*$/i, ".");
  const level = worst(what);
  if (!level || /\bno flooding\b/i.test(what)) return null;
  // "Minor flooding is occurring and major flooding is forecast."
  const there = /^(.*?\bflooding (?:is|continues|is already)\b(?: occurring| ongoing)?)/i.exec(what)?.[1] ?? "";
  const now = /\b(?:occurring|ongoing|continues)$/i.test(there) ? worst(there) : 0;
  const says = line(text, /- Forecast\.\.\./);
  const top = /\bcrest(?: of| near| around)? [\d.,]+ (?:feet|ft|cfs) (?:by )?([^.,]*)/i.exec(says);
  // "At 6:30 AM EST Wednesday the stage was 17.5 feet. … a crest of 13.5 feet early Saturday afternoon.": it falls first, and that crest is lower than the water is now.
  const lower = parseFloat(/([\d.]+) (?:feet|ft)\b/i.exec(top?.[0] ?? "")?.[1] ?? "") < parseFloat(only(text, STAGE)?.[6] ?? "");
  // "a crest of 15.1 feet just after midnight tonight. It will then rise to 17.5 feet Tuesday evening.": the first crest isn't when it's highest.
  const crest = top && !lower && !/\b(?:ris(?:e|es|ing)|crests?)\b/i.test(says.slice(top.index + top[0].length - top[1]!.length)) ? top[1] : undefined;
  // "The river has crested", "is currently near its crest": what's left is the way down.
  const over = /\bhas crested\b|\bcurrently near (?:its )?crest\b/i.test(says);
  // "expected to rise to fall below flood stage this morning": a slip, and nobody can tell which.
  const first = says.split(/\.(?: |$)/, 1)[0]!;
  const both = /\bris(?:e|ing)\b/i.test(first) && /\bfall(?:ing)?\b/i.test(first);
  const goes = both ? undefined : /^[^.]*?\b(?:river|creek|water|stage)\b[^.]*?\b(?:expected to|will) (?:continue )?(?:to )?(rise|ris|fall)/i.exec(says)?.[1]?.toLowerCase();
  return {
    level: level as Flood["level"],
    now: now as Flood["now"],
    // "will fall below flood stage late this afternoon before seeing a secondary rise back to major flood stage": no word of falling.
    goes: over || goes === "fall" ? (/\bris(?:e|es|ing)\b/i.test(says) ? null : "down") : goes && !lower ? "up" : null,
    crest: crest && !over ? whenIn(crest, a.sent) : null,
    top: crest != null && !over ? /([\d.]+) (?:feet|ft)\b/i.exec(top![0])?.[1] ?? null : null,
  };
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The bulletin's own clock ("2026-12-25T05:10:00-05:00"), as if it were UTC; null without a zone. */
const localTime = (iso: string) => (/[+-]\d\d:\d\d$/.test(iso) ? Date.parse(`${iso.slice(0, 19)}Z`) : NaN);

/** "early tomorrow afternoon", "just after midnight tonight", "Sunday evening", as a day: read tomorrow, "tomorrow" is another one. */
function whenIn(words: string, sent: string): Crest | null {
  const at = localTime(sent);
  if (Number.isNaN(at)) return null;
  const today = Math.floor(at / DAY);
  const hour = (at % DAY) / 3_600_000;
  if (/^just after midnight tonight\b/i.test(words)) return hour >= 3 ? { day: today + 1, part: "midnight" } : null;
  if (/^(?:late )?tonight\b/i.test(words)) return hour >= 3 ? { day: today, part: "night" } : null;
  const m = /^(?:(early|late) )?(this|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday) (morning|afternoon|evening)\b/i.exec(words);
  if (!m) return null;
  const name = m[2]!.toLowerCase();
  const weekday = DAYS.findIndex((d) => d.toLowerCase() === name);
  // 1970 began on a Thursday.
  const day = name === "this" ? today : name === "tomorrow" ? today + 1 : today + ((weekday - ((today + 4) % 7) + 7) % 7);
  const part = m[3]!.toLowerCase() as "morning" | "afternoon" | "evening";
  return { day, part: m[1]?.toLowerCase() !== "early" || part === "evening" ? part : part === "morning" ? "early" : "noon" };
}

/** Its last hour, counted from its day's midnight. */
const ENDS = { early: 6, morning: 12, noon: 15, afternoon: 18, evening: 24, midnight: 3, night: 30 } as const;
const WORDS = {
  early: ["early this morning", "early tomorrow morning", "early {day} morning"],
  morning: ["this morning", "tomorrow morning", "{day} morning"],
  noon: ["early this afternoon", "early tomorrow afternoon", "early {day} afternoon"],
  afternoon: ["this afternoon", "tomorrow afternoon", "{day} afternoon"],
  evening: ["this evening", "tomorrow evening", "{day} evening"],
  midnight: ["just after midnight", "around midnight tonight", "early {day} morning"],
  night: ["tonight", "tomorrow night", "{day} night"],
} as const;

/** "tomorrow afternoon", by now; null once it's over. */
function crestWords(c: Crest, sent: string, now: number, t: Translator): string | null {
  const here = now + (localTime(sent) - Date.parse(sent));
  if (here >= c.day * DAY + ENDS[c.part] * 3_600_000) return null;
  const ahead = c.day - Math.floor(here / DAY);
  // A night goes on after midnight.
  return t(WORDS[c.part][Math.min(2, Math.max(0, ahead))]!, { day: t(DAYS[(c.day + 4) % 7]!) });
}

export interface Gauge {
  /** The water at the gauge, and when that was (epoch ms). */
  stage: { feet: string; at: number } | null;
  /** The highest it's forecast to get, and when in words ("early tomorrow afternoon"; null where that can't be read). Null once that's over. */
  crest: { feet: string; when: string | null } | null;
  /** Where flooding begins. */
  floods: string | null;
}
/** What the bulletin says of its one gauge, in its own feet; null where it names none, or several, or no numbers. */
export function gaugeOf(a: Bulletin, now: number, t: Translator): Gauge | null {
  if (!riverOf(a)) return null;
  const text = flat(a);
  const was = only(text, STAGE);
  // Both by the clock of the line's own zone.
  const zone = (ZONES[was?.[4] ?? ""] ?? NaN) * 3_600_000;
  const sent = Date.parse(a.sent) + zone;
  const today = Math.floor(sent / DAY);
  const ago = was ? (((today + 4) % 7) - DAYS.indexOf(was[5]!) + 7) % 7 : 0;
  const local = was ? (today - ago) * DAY + (((+was[1]! % 12) + (was[3] === "P" ? 12 : 0)) * 60 + +(was[2] ?? 0)) * 60_000 : NaN;
  // Two days back at most: an older one isn't how high the water is.
  const stage = was && DAYS.includes(was[5]!) && local <= sent && sent - local < 2 * DAY ? { feet: was[6]!, at: local - zone } : null;
  const f = floodOf(a);
  const when = f?.crest ? crestWords(f.crest, a.sent, now, t) : null;
  const crest = f?.top && (when || !f.crest) ? { feet: f.top, when } : null;
  const floods = only(text, /- Flood stage is (\d+(?:\.\d+)?) feet\b/g)?.[1] ?? null;
  return stage || crest || floods ? { stage, crest, floods } : null;
}

const SPOTS = { at: "{river} at {place}", near: "{river} near {place}", above: "{river} above {place}", below: "{river} below {place}" } as const;
/** "Passaic River at Pine Brook" */
export const riverWords = ({ river, spot }: River, t: Translator) => (spot ? t(SPOTS[spot.how], { river, place: spot.place }) : river);

const TITLES = {
  1: ["Minor flooding now", "Minor flooding forecast"],
  2: ["Moderate flooding now", "Moderate flooding forecast"],
  3: ["Major flooding now", "Major flooding forecast"],
} as const;
const MEANS = {
  1: "Low roads and low ground near the river can be under water.",
  2: "Some buildings and roads near the river can be under water.",
  3: "Many buildings and roads can be under water.",
} as const;

/** "Major flooding forecast: Passaic River at Pine Brook"; where the bulletin doesn't say how bad it is, "Flood Warning: Manasquan River at Allenwood"; the name as it was for every other alert. */
export function withRiver(name: string, a: Bulletin, t: Translator): string {
  const [river, f] = [riverOf(a), floodOf(a)];
  const what = f ? t(TITLES[f.level][f.now >= f.level ? 0 : 1]) : name;
  return river ? t("{warning}: {river}", { warning: what, river: riverWords(river, t) }) : what;
}

/** What stands under that name (the page puts "Flood Warning." before it: flood-part): "Highest early tomorrow afternoon. It's flooding already. Many buildings and roads can be under water."; "" where the bulletin doesn't say how bad it is. */
export function underName(a: Bulletin, now: number, t: Translator): string {
  const f = floodOf(a);
  if (!f) return "";
  const crest = f.crest && crestWords(f.crest, a.sent, now, t);
  return [
    crest ? t("Highest {when}.", { when: crest }) : f.goes === "down" && f.now ? t("The water is expected to fall, but it's still high.") : f.goes === "up" && !f.crest ? t("The water is expected to rise.") : "",
    f.now && f.now < f.level ? t("It's flooding already.") : "",
    t(MEANS[f.level]),
  ].filter(Boolean).join(" ");
}

/** Under a flood's notification, whose first words are how bad it gets: the way most people drown. */
export const NOT_THROUGH = "Never drive or walk through water on a road.";

/** The start of its notification, under "Flood Warning: Home": "Major flooding forecast: Passaic River at Pine Brook. Highest …"; "" where neither is known. */
export const floodLead = (a: Bulletin, now: number, t: Translator): string => {
  const [river, under] = [riverOf(a), underName(a, now, t)];
  return [(river || under) && `${under ? withRiver("", a, t) : riverWords(river!, t)}.`, under].filter(Boolean).join(" ");
};
