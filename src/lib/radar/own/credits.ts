import type { RadarFrame } from "../frames";
import type { OwnSourceId } from "./tiles";

/** Whose the pictures are that our server makes: CC BY asks for the owner's name, the license, and a word that they were changed; Italy's CC BY-SA also that ours is under the same (italy.ts). */
const CC = '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>, cleaned and recolored';
export const OWN_CREDITS: Record<OwnSourceId, string> = {
  opera: `Radar in Europe: <a href="https://www.eumetnet.eu/observations/weather-radar-network/" target="_blank">EUMETNET OPERA</a>, ${CC}`,
  brazil: `Radar in Brazil: <a href="https://data.inpe.br/" target="_blank">INPE</a>, DECEA, Cemaden, SDC/SC, INEA/RJ, ${CC}`,
  italy: 'Radar in Italy: <a href="https://radar.protezionecivile.it/" target="_blank">Radar-DPC, Dipartimento della Protezione Civile</a>, cleaned and recolored. These pictures too: <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank">CC BY-SA 4.0</a>',
};

/** Frames with their owner's credit on them, which the map shows with the pictures. */
export const credited = (src: string, frames: RadarFrame[]): RadarFrame[] => (src in OWN_CREDITS ? frames.map((f) => ({ ...f, attribution: OWN_CREDITS[src as OwnSourceId] })) : frames);
