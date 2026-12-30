import type { Translator } from "../../i18n/core";
import type { RadarFrame } from "../frames";
import { isOwnSource, type OwnSourceId } from "./tiles";

/** Whose the pictures are that our server makes: CC BY asks for the owner's name, the license, and a word that they were changed; Italy's CC BY-SA also that ours is under the same (italy.ts); Singapore's has its own notice (singapore.ts). */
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
    // (With its address in words: on exported pictures and films there is no link.)
    case "singapore":
      return `${t("Radar in {place}", { place: t("Singapore") })}: ${t("contains information from {dataset} of the National Environment Agency (data.gov.sg), made available under the terms of the {licence}", { dataset: link("https://data.gov.sg/datasets/d_418e9ac3414fd927b7405631e0a7bc82/view", "Weather Radar Images"), licence: link("https://data.gov.sg/open-data-licence", "Singapore Open Data Licence version 1.0 (data.gov.sg/open-data-licence)") })}, ${changed}`;
  }
};

/** Frames with their owner's credit on them, which the map shows with the pictures. */
export const credited = (src: string, frames: RadarFrame[], t: Translator): RadarFrame[] => (isOwnSource(src) ? frames.map((f) => ({ ...f, attribution: ownCredit(src, t) })) : frames);
