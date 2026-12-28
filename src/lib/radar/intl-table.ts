/**
 * The radars outside the US and Canada that the map has (intl.ts says what each field means). A file of its own, for the
 * first map that looks there: intl-load.ts puts them in intl.ts's table, or intl-far.ts for tests.
 */
import { type INTL_RADARS, reaches } from "./intl";
import { BRAZIL_RADARS } from "./own/brazil";
import { europeSees } from "./own/europe-seen";
import { allInItaly, touchesItaly } from "./own/italy";
import { OWN_BOXES, OWN_MAXZOOM, OWN_MINZOOM, OWN_TILE, ownTileUrl, PAST } from "./own/tiles";

/** `20261019172500` (JMA's UTC stamp) ↔ ISO. */
export const jmaStamp = (iso: string) => iso.replace(/[-:T]/g, "").slice(0, 12) + "00";

export const FAR: Omit<typeof INTL_RADARS, "eccc" | "italy"> = {
  opera: {
    id: "opera",
    country: "Europe",
    agency: "EUMETNET OPERA",
    short: "OPERA",
    bounds: OWN_BOXES.opera,
    sees: europeSees,
    mayLag: 60,
    // Every 5, but a loop takes every other one (server/own-radar/europe.ts).
    stepMin: 10,
    latencyMin: 10,
    times: "own",
    maxzoom: OWN_MAXZOOM,
    minzoom: OWN_MINZOOM,
    tileSize: OWN_TILE,
    measures: "reflectivity",
    tileUrl: ownTileUrl("opera"),
  },
  brazil: {
    id: "brazil",
    country: "Brazil",
    agency: "INPE",
    short: "INPE",
    bounds: OWN_BOXES.brazil,
    sees: (view) => BRAZIL_RADARS.some((r) => reaches([r], r.km, view)),
    mayLag: 60,
    stepMin: 10,
    latencyMin: 22,
    times: "own",
    maxzoom: OWN_MAXZOOM,
    minzoom: OWN_MINZOOM,
    tileSize: OWN_TILE,
    measures: "reflectivity",
    tileUrl: ownTileUrl("brazil"),
  },
  jma: {
    id: "jma",
    country: "Japan",
    agency: "Japan Meteorological Agency",
    short: "JMA",
    bounds: [118, 20, 150, 48],
    stepMin: 5,
    latencyMin: 5,
    times: "jma",
    maxzoom: 10,
    minzoom: 4,
    tileSize: 256,
    measures: "precipitation rate",
    attribution: "Radar: Japan Meteorological Agency",
    tileUrl: (iso) => {
      const s = jmaStamp(iso);
      return `https://www.jma.go.jp/bosai/jmatile/data/nowc/${s}/none/${s}/surf/hrpns/{z}/{x}/{y}.png`;
    },
  },
};

/** Italy's, where our server makes them, and Europe's without what's Italy's then: each place has one of the two (own/italy.ts). */
export const WITH_ITALY: Pick<typeof INTL_RADARS, "italy" | "opera"> = {
  italy: {
    ...FAR.opera,
    id: "italy",
    country: "Italy",
    // Its license is named wherever its name is (own/italy.ts).
    agency: "Radar-DPC (CC BY-SA 4.0)",
    short: "DPC",
    bounds: OWN_BOXES.italy,
    sees: touchesItaly,
    latencyMin: 12,
    tileUrl: ownTileUrl("italy"),
    whole: { ...FAR.opera, id: "italy", bounds: OWN_BOXES.italy, tileUrl: ownTileUrl(PAST) },
  },
  opera: { ...FAR.opera, whole: FAR.opera, sees: (view) => europeSees(view) && !allInItaly(view), tileUrl: ownTileUrl("opera.it") },
};
