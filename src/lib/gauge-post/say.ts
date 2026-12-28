/** The post in plain sentences, from the same numbers as the picture: on the page, and for whoever can't see the map. */
import type { Translator } from "../i18n/core";
import { fmtIn } from "../weather/view";
import type { GaugePost, Level } from "./post";

export interface How {
  t: Translator;
  unit: "ft" | "m";
  now: number;
}

export const LEVEL_WORDS: Record<Level, string> = { action: "near flood stage", minor: "minor flooding", moderate: "moderate flooding", major: "major flooding" };

export function height(feet: number, h: How): string {
  const v = h.unit === "m" ? feet * 0.3048 : feet;
  const digits = h.unit === "m" ? 2 : 1;
  return `${v.toLocaleString(h.t.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u00a0${h.unit}`;
}

/** A time where the gauge is, with its zone, so that nobody takes it for their own. */
export function when(time: number, zone: string, h: How): string {
  const how: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  return fmtIn(zone, how, h.t.locale).format(time);
}

export function ago(time: number, h: How): string {
  const min = Math.max(0, Math.round((h.now - time) / 60_000));
  const f = new Intl.RelativeTimeFormat(h.t.locale, { numeric: "always" });
  return min < 90 ? f.format(-min, "minute") : f.format(-Math.round(min / 60), "hour");
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The two words in the picture: the next flood stage above the water, and the forecast's highest. */
export function labels(p: GaugePost, h: How): { stage: { feet: number; text: string } | null; crest: { feet: number; text: string } | null } {
  const next = p.stages.find((s) => s.level !== "action" && s.feet > (p.now?.feet ?? 0));
  return {
    stage: next ? { feet: next.feet, text: `${capital(h.t(LEVEL_WORDS[next.level]))} ${height(next.feet, h)}` } : null,
    crest: p.crest ? { feet: p.crest.feet, text: `${h.t("Forecast")} ${height(p.crest.feet, h)}` } : null,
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
  const w = h.t;
  const level: string[] = [];
  if (!p.now) level.push(w("No level from this gauge in the last 24 hours."));
  else {
    const { old } = p.now;
    level.push(w(old ? "The last level is old: {level}, measured {ago}." : "Now: {level} on the gauge, measured {ago}.", { level: height(p.now.feet, h), ago: ago(p.now.time, h) }));
    // Only the minor stage says where flooding starts: with none set, it may start below the next.
    const minor = p.stages.find((s) => s.level === "minor");
    const reached = p.now.level;
    if (reached && reached !== "action") level.push(w(old ? "That was {stage} on this gauge." : "That is {stage} on this gauge.", { stage: w(LEVEL_WORDS[reached]) }));
    else if (minor && !old) {
      const gap = height(minor.feet - p.now.feet, h);
      level.push(gap === height(0, h) ? w("That is just below where flooding starts here ({stage}).", { stage: height(minor.feet, h) }) : w("That is {gap} below where flooding starts here ({stage}).", { gap, stage: height(minor.feet, h) }));
    }
    if (old) level.push(w("Nobody can say from here where the water is now."));
  }
  if (p.flowStages) level.push(w("The flood stages of this gauge are set by how much water flows, not by its height, so the height alone doesn't say whether it floods."));
  else if (!p.stages.length) level.push(w("No flood stages are set for this gauge, so its level doesn't say whether it floods."));

  if (p.farZero) level.push(w("This gauge counts its feet from a point far below the river, often from sea level. So there is no 3D post for it."));

  const forecast = p.crest
    ? [
        w(p.crest.past ? "Highest in the forecast: {level}. It was forecast for {time}, and the gauge has sent nothing since to say whether it came." : "Highest in the forecast: {level}, {time}.", { level: height(p.crest.feet, h), time: when(p.crest.time, p.timeZone, h) }),
        p.crest.made ? w("Forecast made {made}.", { made: when(p.crest.made, p.timeZone, h) }) : w("NOAA doesn't say when the forecast was made."),
      ]
    : [w("No forecast for this gauge."), w("That doesn't mean the river stays calm.")];
  if (p.crest) {
    const reached = p.crest.level;
    if (reached) forecast.push(w("That is {stage} on this gauge.", { stage: w(LEVEL_WORDS[reached]) }));
    if (p.crest.stillHigh) forecast.push(w("The river doesn't fall before the forecast ends. It can go higher."));
  }

  const flood = (level: Level | null | undefined) => (level && level !== "action" ? capital(w(LEVEL_WORDS[level])) : null);
  // Flooding comes first: this line may be all that somebody sees.
  const nowFlood = flood(p.now?.level);
  const nextFlood = flood(p.crest?.level);
  const worse = p.now && p.crest && p.crest.level !== p.now.level && p.crest.feet > p.now.feet;
  const ahead = p.crest && nextFlood && (p.crest.past ? w("{stage} was forecast for {time}", { stage: nextFlood, time: when(p.crest.time, p.timeZone, h) }) : w("{stage} in the forecast", { stage: nextFlood }));
  const aheadFeet = ahead && (p.crest!.past ? ahead : w("{stage} in the forecast: {level} on the gauge", { stage: nextFlood!, level: height(p.crest!.feet, h) }));
  const short = !p.now
    ? [w("No level on this gauge now"), aheadFeet].reverse().filter(Boolean).join(". ")
    : nowFlood
      ? w(p.now.old ? "{stage}, but the level is old: {level} on the gauge" : "{stage} now: {level} on the gauge", { stage: nowFlood, level: height(p.now.feet, h) }) + (ahead && worse ? `. ${ahead}` : "")
      : p.now.old
        ? [aheadFeet, w("Old level: {level} on the gauge, measured {ago}", { level: height(p.now.feet, h), ago: ago(p.now.time, h) })].filter(Boolean).join(". ")
        : (aheadFeet ?? w("{level} on the gauge, not on the street", { level: height(p.now.feet, h) }));

  return {
    short,
    level,
    forecast,
    care: [w("This is the height on the gauge, not how deep water is at a street or a house."), w("The river on the map is drawn as it usually lies, not how far its water reaches now."), w("Flash floods don't show on river gauges. Follow official warnings.")],
    words: p.words && {
      intro: w("The weather service on {level}:", { level: height(p.words.feet, h) }),
      text: p.words.text,
      why: w(p.words.about === "crest" ? "Its sentence for the highest level it lists up to the forecast's highest." : p.now?.old ? "Its sentence for the highest level it lists up to the last level." : "Its sentence for the highest level it lists up to the level now."),
      note: h.t.lang === "en" ? "" : w("In English, as the National Weather Service wrote it."),
    },
    noWords: !p.words && p.wordsFrom !== null ? w("The weather service lists what happens here from {level} on.", { level: height(p.wordsFrom, h) }) : null,
  };
}
