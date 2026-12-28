/**
 * A notification of one of Environment Canada's warnings: its own name for it and its own text, in English or French,
 * and as few words of ours as there can be. Free of Intl like the rest of the engine.
 *
 * Android words it in CanadaText.java; canada-checks.json holds both to the same answers: change them together.
 *
 * NOT YET READ BY A NATIVE SPEAKER: every French phrase in this file.
 */
import { startsAt } from "../alert-when";
import type { WeatherAlert } from "../api/types";
import { translate, type Lang } from "../i18n/core";
import { clockFromIso, dayKeyAt, endBy, untilBy } from "./format";

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** No line ends before a colon or within a time. */
const NB = "\u00a0";

/** "16 h", "16 h 5", and with the day when it isn't `now`'s: "jeudi à 16 h", "4 janvier à 16 h". By the offset written in the time. */
export function frenchTime(iso: string, now: number): string {
  const t = Date.parse(iso);
  const { off, name } = clockFromIso(iso)(t, "fr");
  const d = new Date(t + off * 1000);
  const min = d.getUTCMinutes();
  const clock = `${d.getUTCHours()}${NB}h${min ? `${NB}${min}` : ""}${name && ` (${name})`}`;
  if (dayKeyAt(t, off) === dayKeyAt(now, off)) return clock;
  const day = Math.abs(t - now) < 6 * 86_400_000 ? DAYS[d.getUTCDay()]! : `${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${day} à ${clock}`;
}

/** "Début" and "Fin" with a colon need no "au" or "le" that would have to fit the time after them. Each has its day when that isn't today: "Début : vendredi à 0 h. Fin : 13 h." read like today's 13 h. */
function frenchWhen(a: WeatherAlert, now: number): string {
  const end = a.ends ?? a.expires;
  const start = startsAt(a, now);
  // (No end that can be read: it goes on.)
  return [start != null && `Début${NB}: ${frenchTime(a.onset!, now)}.`, Number.isFinite(Date.parse(end)) && `Fin${NB}: ${frenchTime(end, now)}.`].filter(Boolean).join(" ");
}

const oneStop = (s: string) => s.replace(/\.\.$/, ".");

/** `lang`: the app's, for our words around an English warning. A French one has French ones. */
export function canadaNotification(a: WeatherAlert, place: string, now: number, lang: Lang, h24: boolean): { title: string; body: string } {
  const said = a.said!;
  const end = a.ends ?? a.expires;
  const start = startsAt(a, now);
  const when =
    said.lang === "fr"
      ? frenchWhen(a, now)
      : !Number.isFinite(Date.parse(end))
        ? start == null ? "" : oneStop(translate(lang, "From {start}.", { start: untilBy(clockFromIso(a.onset!), start, now, lang, h24) }))
        : oneStop(start == null ? translate(lang, "Until {time}.", { time: endBy(clockFromIso(end), Date.parse(end), now, lang, h24) }) : translate(lang, "From {start} until {time}.", { start: untilBy(clockFromIso(a.onset!), start!, now, lang, h24), time: endBy(clockFromIso(end), Date.parse(end), now, lang, h24, start) }));
  return {
    title: said.lang === "fr" ? `${said.name}${NB}: ${place}` : `${said.name}: ${place}`,
    // In Canada's own words and all of them, for its warnings may be passed on, not altered: what a shorter text leaves
    // out can be the advice. Whose words they are comes first, since devices show or keep only the beginning.
    body: [said.color ? `${said.color}.` : "", when, a.areaDesc ? `${a.areaDesc}.` : "", said.lang === "fr" ? `Environnement Canada${NB}:` : "Environment Canada:", said.text.trim()].filter(Boolean).join(" "),
  };
}
