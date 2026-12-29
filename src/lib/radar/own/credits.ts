import type { Translator } from "../../i18n/core";
import type { RadarFrame } from "../frames";
import { isOwnSource, type OwnSourceId } from "./tiles";

/** Whose the pictures are that our server makes: CC BY asks for the owner's name, the license, and a word that they were changed; Italy's CC BY-SA also that ours is under the same (italy.ts). */
const link = (to: string, name: string) => `<a href="${to}" target="_blank">${name}</a>`;
const CC = link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0");
export const ownCredit = (src: OwnSourceId, t: Translator): string => {
  const changed = t("cleaned and recolored");
  switch (src) {
    case "opera":
      return `${t("Radar in {place}", { place: t("Europe") })}: ${link("https://www.eumetnet.eu/observations/weather-radar-network/", "EUMETNET OPERA")}, ${CC}, ${changed}`;
    case "brazil":
      return `${t("Radar in {place}", { place: t("Brazil") })}: ${link("https://data.inpe.br/", "INPE")}, DECEA, Cemaden, SDC/SC, INEA/RJ, ${CC}, ${changed}`;
    case "italy":
      return `${t("Radar in {place}", { place: t("Italy") })}: ${link("https://radar.protezionecivile.it/", "Radar-DPC, Dipartimento della Protezione Civile")}, ${changed}. ${t("These pictures too:")} ${link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}`;
  }
};

/** Frames with their owner's credit on them, which the map shows with the pictures. */
export const credited = (src: string, frames: RadarFrame[], t: Translator): RadarFrame[] => (isOwnSource(src) ? frames.map((f) => ({ ...f, attribution: ownCredit(src, t) })) : frames);
