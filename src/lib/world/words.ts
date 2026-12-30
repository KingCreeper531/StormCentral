/**
 * Other countries' warnings in our words: only what their codes say, each phrase by hand in English here and in Spanish in
 * i18n/es/world.ts. Nothing is put together from parts that could disagree, and the issuer's text is never translated.
 */
import type { Translator } from "../i18n/core";
import { agoInText } from "../time";
import { endIn, issuedIn, untilIn } from "../weather/view";
import type { WorldSourceNow } from "./answers";
import type { Danger, ResponseType, Severity, WorldWarning } from "./types";

export const DANGER_WARNING: Record<Danger, string> = {
  wind: "Wind warning",
  thunderstorm: "Thunderstorm warning",
  tornado: "Tornado warning",
  hail: "Hail warning",
  rain: "Rain warning",
  flood: "Flood warning",
  "flash-flood": "Flash flood warning",
  "rain-flood": "Rain and flood warning",
  coast: "Coast: high sea or flooding",
  "storm-surge": "Storm surge warning",
  waves: "High waves warning",
  snow: "Snow warning",
  "snow-ice": "Snow or ice warning",
  ice: "Ice warning",
  "ship-ice": "Icing on ships",
  avalanche: "Avalanche warning",
  cold: "Cold warning",
  heat: "Heat warning",
  fog: "Fog warning",
  dust: "Dust or sand warning",
  fire: "Fire danger warning",
  cyclone: "Tropical cyclone warning",
  tsunami: "Tsunami warning",
  landslide: "Landslide warning",
  drought: "Drought warning",
  air: "Air quality warning",
  other: "Official warning",
};
/** The danger alone, to go after "Danger:". */
const DANGER: Record<Exclude<Danger, "other">, string> = {
  wind: "wind", thunderstorm: "thunderstorms", tornado: "a tornado", hail: "hail", rain: "rain", flood: "flooding", "flash-flood": "flash floods", "rain-flood": "rain and flooding", coast: "high sea or flooding on the coast",
  "storm-surge": "storm surge", waves: "high waves", snow: "snow", "snow-ice": "snow or ice", ice: "ice", "ship-ice": "icing on ships", avalanche: "avalanches", cold: "cold", heat: "heat", fog: "fog", dust: "dust or sand", fire: "fire",
  cyclone: "a tropical cyclone", tsunami: "a tsunami", landslide: "landslides", drought: "drought", air: "bad air",
};
/** The country's own word for its level. */
const LEVEL: Record<string, string> = { Yellow: "Yellow level", Orange: "Orange level", Red: "Red level", Violet: "Violet level" };
/** CAP's word, where the issuer has no level of its own: always with whose it is, for some call every rain extreme. */
const SEVERITY: Record<Severity, string | null> = { Extreme: "Severity by {issuer}: extreme", Severe: "Severity by {issuer}: severe", Moderate: "Severity by {issuer}: moderate", Minor: "Severity by {issuer}: minor", Unknown: null };
const ASKS: Partial<Record<ResponseType, string>> = {
  Shelter: "Get to a safe place.",
  Evacuate: "Some people have to leave: read who in the text.",
  Prepare: "Get ready.",
  Avoid: "Stay away from the danger.",
  Execute: "Follow the instructions in the text.",
  Monitor: "Keep checking for updates.",
};

/** The issuer's words in the reader's language when it has them, else its first. */
export function bestLang(langs: readonly string[], t: Pick<Translator, "lang">): string | undefined {
  const base = (l: string) => l.toLowerCase().split("-")[0];
  return langs.find((l) => base(l) === t.lang) ?? langs[0];
}
export const titleOf = (w: Pick<WorldWarning, "danger">, t: Translator) => t(DANGER_WARNING[w.danger]);
/** What a line begins with: ours, but the issuer's own name where ours would say nothing, or where its language has another word for "warning" than this app (Ecuador's "advertencia" is a warning, here it's the mildest of three). */
export function leadsWith(w: Pick<WorldWarning, "danger" | "names">, source: Pick<WorldSourceNow, "ownTitle">, t: Translator): { lang: string | undefined; name: string | undefined; own: boolean } {
  const lang = bestLang(Object.keys(w.names), t);
  const name = lang ? w.names[lang] : undefined;
  return { lang, name, own: !!name && (!!source.ownTitle || w.danger === "other" || (t.lang === "es" && /^es\b/i.test(lang!))) };
}
/** Under the issuer's own name: what it's about, without a second word for "warning". */
export const aboutOf = (w: Pick<WorldWarning, "danger">, t: Translator) => (w.danger === "other" ? t(DANGER_WARNING.other) : t("Danger: {what}", { what: t(DANGER[w.danger]) }));
export const levelOf = (w: Pick<WorldWarning, "level" | "severity">, issuer: string, t: Translator): string | null => {
  const word = w.level ? LEVEL[w.level.word] : SEVERITY[w.severity];
  return word ? t(word, { issuer }) : null;
};
/** Before it begins, nobody is sent anywhere: "Get ready." */
export const asksOf = (w: Pick<WorldWarning, "asks" | "begins">, now: number, t: Translator): string => {
  const early = Date.parse(w.begins ?? "") > now;
  return [...new Set(w.asks.map((a) => (early && (a === "Shelter" || a === "Evacuate") ? "Prepare" : a)))].flatMap((a) => (ASKS[a] ? t(ASKS[a]) : [])).join(" ");
};

/** "Until Wed 5:00 PM", "From 9:00 PM until midnight Friday", "No end time given". By the clocks of the country it's for. */
export function whenOf(w: Pick<WorldWarning, "begins" | "ends" | "endUnclear">, zone: string, now: number, t: Translator): string {
  const begins = w.begins && Date.parse(w.begins) > now ? Date.parse(w.begins) : null;
  const start = begins == null ? null : untilIn(zone, begins, now, t);
  if (w.ends) {
    const when = endIn(zone, w.ends, now, t, begins ?? now);
    return start ? t("From {start} until {when}", { start, when }) : t("Until {when}", { when });
  }
  const end = w.endUnclear ? t("The end isn't clear. It may still be on.") : t("No end time given");
  return start ? `${t("From {start}", { start })}. ${end}` : end;
}
export const issuedOf = (w: Pick<WorldWarning, "sent">, issuer: string, zone: string, now: number, t: Translator) => t("Issued {when} by {issuer}", { issuer, when: issuedIn(zone, w.sent, now, t) });
export const areaOf = (w: Pick<WorldWarning, "area" | "where">, issuer: string, t: Translator): string =>
  !w.area ? t("We can't show its area on the map.") : w.area.by === "drawn" ? t("Warned area drawn by {issuer}.", { issuer }) : t("For the whole region: {name}.", { name: w.where.join(", ") });

/** The issuer's headline as a title, without the times that Norway's program writes behind it (", 2026-12-28T00:00:00+00:00, ..."): these stand under it by the clocks of the place. Its own text, one tap away, keeps them. */
export const headOf = (headline: string): string => headline.replace(/(?:,?\s*\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:?\d\d))+[.\s]*$/, "") || headline;

/** What can be said of a source's list as it is now, in a sentence. */
export function tellsText({ tells, issuer }: Pick<WorldSourceNow, "tells" | "issuer">, now: number, t: Translator): string {
  switch (tells.is) {
    case "without":
      return t("We don't get this country's official warnings. There may be some.");
    case "looking":
      return t("Getting the warnings of {issuer}. There may be some.", { issuer });
    case "silent":
      return t("We can't get the warnings of {issuer} right now.", { issuer });
    case "old":
      return t("The warnings of {issuer} are from {ago}. There may be newer ones.", { issuer, ago: agoInText(tells.asOf, now, t) });
    case "quiet":
      // An empty list has no time: it can have emptied a minute ago.
      return t(tells.newestAt ? "Nothing has come from {issuer} for a long time. That doesn't mean there are no warnings." : "The list of {issuer} is empty right now. That doesn't mean there are no warnings.", { issuer });
    case "partial":
      return `${t("Warnings of {issuer}, by its list from {ago}.", { issuer, ago: agoInText(tells.asOf, now, t) })} ${tells.unread ? t("Some of them couldn't be read.") : ""} ${tells.undrawn ? t(tells.sea ? "Those for the sea are told in words, not on the map." : "Some of them can't be placed on the map.") : ""}`.trim();
    case "whole":
      return t("Warnings of {issuer}, by its list from {ago}.", { issuer, ago: agoInText(tells.asOf, now, t) });
  }
}

/** The same in a few words, to go after the country's name in the map's key: only what an empty map would keep to itself. */
export function shortTells({ tells }: Pick<WorldSourceNow, "tells">, now: number, t: Translator): string | null {
  switch (tells.is) {
    case "looking":
      return t("getting its list");
    case "without":
    case "silent":
      return t("no list right now");
    case "old":
      return t("list from {ago}", { ago: agoInText(tells.asOf, now, t) });
    case "quiet":
      return t(tells.newestAt ? "nothing new for a long time" : "its list is empty");
    case "partial":
      return tells.unread ? t("some couldn't be read") : t(tells.sea ? "those for the sea only in words" : "some can't be placed on the map");
    case "whole":
      return null;
  }
}
