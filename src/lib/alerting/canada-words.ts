/**
 * A notification of one of Environment Canada's warnings: its own name for it and its own text, in English or French,
 * and as few words of ours as there can be. Free of Intl like the rest of the engine.
 *
 * NOT YET READ BY A NATIVE SPEAKER: every French phrase in this file.
 */
import { startsAt } from "../alert-when";
import type { WeatherAlert } from "../api/types";
import { translate, type Lang } from "../i18n/core";
import { dayKeyAt, untilFromIso } from "./format";

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** "16 h", "16 h 30", and with the day when it isn't `now`'s: "jeudi, 16 h", "4 janvier, 16 h". By the offset written in the time. */
export function frenchTime(iso: string, now: number): string {
  const [, sign, h, m] = /([+-])(\d\d):(\d\d)$/.exec(iso) ?? [];
  const off = sign ? (sign === "-" ? -1 : 1) * (Number(h) * 3600 + Number(m) * 60) : 0;
  const t = Date.parse(iso);
  const d = new Date(t + off * 1000);
  const min = d.getUTCMinutes();
  const clock = `${d.getUTCHours()} h${min ? ` ${min < 10 ? "0" : ""}${min}` : ""}`;
  if (dayKeyAt(t, off) === dayKeyAt(now, off)) return clock;
  const day = Math.abs(t - now) < 6 * 86_400_000 ? DAYS[d.getUTCDay()]! : `${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${day}, ${clock}`;
}

/** "Début" and "Fin" with a colon need no "à", "au" or "le" that would have to fit the time after them. */
function frenchWhen(a: WeatherAlert, now: number): string {
  const end = a.ends ?? a.expires;
  const start = startsAt(a, now);
  return start == null ? `Fin : ${frenchTime(end, now)}.` : `Début : ${frenchTime(a.onset!, now)}. Fin : ${frenchTime(end, start)}.`;
}

/**
 * How much of Canada's text a notification has: its first paragraph, that marked as an excerpt with where the whole one
 * is, or all of it (the device cuts it where it has no more room). Which one their licence wants is this one line.
 */
export type Shown = "first" | "excerpt" | "whole";
const SHOWN: Shown = "excerpt";

const firstParagraph = (text: string) => text.split(/\n\s*\n/)[0]!.replace(/\s+/g, " ").trim();
const oneStop = (s: string) => s.replace(/\.\.$/, ".");

/** `lang`: the app's, for our words around an English warning. A French one has French ones. */
export function canadaNotification(a: WeatherAlert, place: string, now: number, lang: Lang, h24: boolean, shown: Shown = SHOWN): { title: string; body: string } {
  const said = a.said!;
  const until = (iso: string, from: number) => untilFromIso(iso, from, lang, h24);
  const end = a.ends ?? a.expires;
  const start = startsAt(a, now);
  const when =
    said.lang === "fr"
      ? frenchWhen(a, now)
      : oneStop(start == null ? translate(lang, "Until {time}.", { time: until(end, now) }) : translate(lang, "From {start} until {time}.", { start: until(a.onset!, now), time: until(end, start) }));
  const fr = said.lang === "fr";
  const whole = said.text.trim();
  const first = firstParagraph(whole);
  const text = shown === "whole" ? whole : shown === "excerpt" && first !== whole ? (fr ? `Extrait : « ${first} » Texte complet : meteo.gc.ca.` : `Excerpt: "${first}" Full text: weather.gc.ca.`) : first;
  return {
    title: said.lang === "fr" ? `${said.name} : ${place}` : `${said.name}: ${place}`,
    // In Canada's own words: its warnings may be passed on, not rewritten.
    body: [said.color ? `${said.color}.` : "", when, a.areaDesc ? `${a.areaDesc}.` : "", text, said.lang === "fr" ? "(Environnement Canada)" : "(Environment Canada)"].filter(Boolean).join(" "),
  };
}
