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
  coast: "Coastal warning",
  waves: "High waves warning",
  snow: "Snow warning",
  ice: "Ice warning",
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
/** The country's own word for its level. */
const LEVEL: Record<string, string> = { Yellow: "Level yellow", Orange: "Level orange", Red: "Level red", Violet: "Level violet" };
/** CAP's word, where the issuer has no level of its own: said to be the message's, for it's no level to compare. */
const SEVERITY: Record<Severity, string | null> = { Extreme: "Marked “extreme” in the message", Severe: "Marked “severe” in the message", Moderate: "Marked “moderate” in the message", Minor: "Marked “minor” in the message", Unknown: null };
const ASKS: Partial<Record<ResponseType, string>> = {
  Shelter: "Take shelter.",
  Evacuate: "Leave the area.",
  Prepare: "Get ready.",
  Avoid: "Stay away from the danger.",
  Execute: "Follow the instructions in the text.",
  Monitor: "Watch for further news.",
};

/** The issuer's words in the reader's language when it has them, else its first. */
export function bestLang(langs: readonly string[], t: Pick<Translator, "lang">): string | undefined {
  const base = (l: string) => l.toLowerCase().split("-")[0];
  return langs.find((l) => base(l) === t.lang) ?? langs[0];
}
export const titleOf = (w: Pick<WorldWarning, "danger">, t: Translator) => t(DANGER_WARNING[w.danger]);
export const levelOf = (w: Pick<WorldWarning, "level" | "severity">, t: Translator): string | null => {
  const word = w.level ? LEVEL[w.level.word] : SEVERITY[w.severity];
  return word ? t(word) : null;
};
export const asksOf = (w: Pick<WorldWarning, "asks">, t: Translator): string => w.asks.flatMap((a) => (ASKS[a] ? t(ASKS[a]) : [])).join(" ");

/** "Until Wed 5:00 PM", "From 9:00 PM until midnight Friday", "No end time given". By the clocks of the country it's for. */
export function whenOf(w: Pick<WorldWarning, "begins" | "ends" | "endUnclear">, zone: string, now: number, t: Translator): string {
  const begins = w.begins && Date.parse(w.begins) > now ? Date.parse(w.begins) : null;
  const start = begins == null ? null : untilIn(zone, begins, now, t);
  if (w.ends) {
    const when = endIn(zone, w.ends, now, t, begins ?? now);
    return start ? t("From {start} until {when}", { start, when }) : t("Until {when}", { when });
  }
  const end = w.endUnclear ? t("End time unclear") : t("No end time given");
  return start ? `${t("From {start}", { start })}. ${end}` : end;
}
export const issuedOf = (w: Pick<WorldWarning, "sent">, issuer: string, zone: string, now: number, t: Translator) => t("Issued {when} by {issuer}", { issuer, when: issuedIn(zone, w.sent, now, t) });
export const areaOf = (w: Pick<WorldWarning, "area" | "where">, issuer: string, t: Translator): string =>
  !w.area ? t("It came without a shape we can draw.") : w.area.by === "drawn" ? t("Warned area drawn by {issuer}.", { issuer }) : t("For the whole region: {name}.", { name: w.where.join(", ") });

/** What can be said of a source's list as it is now, in a sentence. */
export function tellsText({ tells, issuer }: Pick<WorldSourceNow, "tells" | "issuer">, now: number, t: Translator): string {
  switch (tells.is) {
    case "without":
      return t("We don't get official warnings from here.");
    case "silent":
      return t("We can't get the warnings of {issuer} right now.", { issuer });
    case "old":
      return t("The warnings of {issuer} are from {ago}. There may be newer ones.", { issuer, ago: agoInText(tells.asOf, now, t) });
    case "quiet":
      return t("Nothing has come from {issuer} for a long time. That doesn't mean there are no warnings.", { issuer });
    case "partial":
      return `${t("Warnings of {issuer}, by its list from {ago}.", { issuer, ago: agoInText(tells.asOf, now, t) })} ${t("Some of them can't be placed on the map.")}`;
    case "whole":
      return t("Warnings of {issuer}, by its list from {ago}.", { issuer, ago: agoInText(tells.asOf, now, t) });
  }
}
