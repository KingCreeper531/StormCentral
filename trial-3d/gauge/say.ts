/** The post in plain sentences, from the same numbers as the picture: on the page, and for whoever can't see the map. */
import { es } from "./es";
import { stageAt, type GaugePost, type Level } from "./post";

export type Lang = "en" | "es";
export interface How {
  lang: Lang;
  unit: "ft" | "m";
  now: number;
  /** A past flood: only its recorded highest level, with no "now" anywhere. */
  replay?: boolean;
}

export const LEVEL_WORDS: Record<Level, string> = { action: "near flood stage", minor: "minor flooding", moderate: "moderate flooding", major: "major flooding" };

export const t = (lang: Lang, key: string, vars: Record<string, string> = {}) => ((lang === "es" ? es[key] : undefined) ?? key).replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
const locale = (lang: Lang) => (lang === "es" ? "es-US" : "en-US");

export function height(feet: number, h: How): string {
  const v = h.unit === "m" ? feet * 0.3048 : feet;
  const digits = h.unit === "m" ? 2 : 1;
  return `${v.toLocaleString(locale(h.lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u00a0${h.unit}`;
}

/** The day where the gauge is: for a replay, always with its year. */
export function day(time: number, zone: string, h: How): string {
  return new Intl.DateTimeFormat(locale(h.lang), { year: "numeric", month: "short", day: "numeric", timeZone: zone }).format(time);
}

/** A time where the gauge is, with its zone, so that nobody takes it for their own. */
export function when(time: number, zone: string, h: How): string {
  const how: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try {
    return new Intl.DateTimeFormat(locale(h.lang), { ...how, timeZone: zone }).format(time);
  } catch {
    return new Intl.DateTimeFormat(locale(h.lang), { ...how, timeZone: "UTC" }).format(time);
  }
}

export function ago(time: number, h: How): string {
  const min = Math.max(0, Math.round((h.now - time) / 60_000));
  const f = new Intl.RelativeTimeFormat(locale(h.lang), { numeric: "always" });
  return min < 90 ? f.format(-min, "minute") : f.format(-Math.round(min / 60), "hour");
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The two words in the picture: the next flood stage above the water, and the forecast's highest. */
export function labels(p: GaugePost, h: How): { stage: { feet: number; text: string } | null; crest: { feet: number; text: string } | null } {
  const next = p.stages.find((s) => s.level !== "action" && s.feet > (p.now?.feet ?? 0));
  return {
    stage: next ? { feet: next.feet, text: `${capital(t(h.lang, LEVEL_WORDS[next.level]))} ${height(next.feet, h)}` } : null,
    crest: p.crest ? { feet: p.crest.feet, text: `${t(h.lang, "Forecast")} ${height(p.crest.feet, h)}` } : null,
  };
}

export interface Said {
  /** The one short line over the map. */
  short: string;
  level: string[];
  forecast: string[];
  /** Always there, whatever else is. */
  care: string[];
  words: { intro: string; text: string; why: string; note: string } | null;
  noWords: string | null;
}

export function say(p: GaugePost, h: How): Said {
  const { lang } = h;
  const w = (key: string, vars?: Record<string, string>) => t(lang, key, vars);
  const level: string[] = [];
  if (!p.now) level.push(w("No level from this gauge in the last 24 hours."));
  else {
    if (h.replay) level.push(w("Replay of {day}. This is not now.", { day: day(p.now.time, p.timeZone, h) }), w("The highest recorded then: {level} on the gauge.", { level: height(p.now.feet, h) }));
    else level.push(w(p.now.old ? "The last level is old: {level}, measured {ago}." : "Now: {level} on the gauge, measured {ago}.", { level: height(p.now.feet, h), ago: ago(p.now.time, h) }));
    const minor = p.stages.find((s) => s.level !== "action");
    const reached = stageAt(p, p.now.feet);
    if (reached && reached !== "action") level.push(w("That is {stage} on this gauge.", { stage: w(LEVEL_WORDS[reached]) }));
    else if (minor) level.push(w("That is {gap} below where flooding starts here ({stage}).", { gap: height(minor.feet - p.now.feet, h), stage: height(minor.feet, h) }));
  }
  if (!p.stages.length) level.push(w("No flood stages are set for this gauge, so its level doesn't say whether it floods."));

  if (p.farZero) level.push(w("This gauge counts its feet from a point far below the river, often from sea level. So there is no 3D post for it."));

  const forecast = p.crest
    ? [w("Highest in the forecast: {level}, {time}. Forecast made {made}.", { level: height(p.crest.feet, h), time: when(p.crest.time, p.timeZone, h), made: when(p.crest.made, p.timeZone, h) })]
    : h.replay ? [w("The forecast of that day isn't part of this replay. The flood stages are today's.")] : [w("No forecast for this gauge."), w("That doesn't mean the river stays calm.")];
  if (p.crest) {
    const reached = stageAt(p, p.crest.feet);
    if (reached) forecast.push(w("That is {stage} on this gauge.", { stage: w(LEVEL_WORDS[reached]) }));
    if (p.crest.stillRising) forecast.push(w("The river is still rising where the forecast ends. It can go higher."));
  }

  const flood = (feet: number | undefined) => {
    const s = feet === undefined ? null : stageAt(p, feet);
    return s && s !== "action" ? capital(w(LEVEL_WORDS[s])) : null;
  };
  // Flooding comes first: this line may be all that somebody sees.
  const nowFlood = flood(p.now?.feet);
  const nextFlood = flood(p.crest?.feet);
  const short = h.replay && p.now
    ? w("Replay, {day}: {what}", { day: day(p.now.time, p.timeZone, h), what: [nowFlood, w("{level} on the gauge", { level: height(p.now.feet, h) })].filter(Boolean).join(", ") })
    : !p.now
    ? nextFlood
      ? w("{stage} in the forecast: {level} on the gauge", { stage: nextFlood, level: height(p.crest!.feet, h) })
      : w("No level on this gauge now")
    : nowFlood
      ? w(p.now.old ? "{stage}, but the level is old: {level} on the gauge" : "{stage} now: {level} on the gauge", { stage: nowFlood, level: height(p.now.feet, h) })
      : nextFlood
        ? w("{stage} in the forecast: {level} on the gauge", { stage: nextFlood, level: height(p.crest!.feet, h) })
        : w("{level} on the gauge, not on the street", { level: height(p.now.feet, h) });

  return {
    short,
    level,
    forecast,
    care: [w("This is the height on the gauge, not how deep water is at a street or a house."), w("The river on the map is drawn as it usually lies, not how far its water reaches now."), w("Flash floods don't show on river gauges. Follow official warnings.")],
    words: p.words && {
      intro: w("The weather service on {level}:", { level: height(p.words.feet, h) }),
      text: p.words.text,
      why: w(h.replay ? "Its sentence today for the highest level it lists up to the recorded one." : p.words.about === "crest" ? "Its sentence for the highest level it lists up to the forecast's highest." : "Its sentence for the highest level it lists up to the level now."),
      note: lang === "en" ? "" : w("In English, as the National Weather Service wrote it."),
    },
    noWords: !p.words && p.wordsFrom !== null ? w("The weather service lists what happens here from {level} on.", { level: height(p.wordsFrom, h) }) : null,
  };
}
