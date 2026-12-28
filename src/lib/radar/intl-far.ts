/**
 * The radars outside the US and Canada that the map has (intl.ts has the table and says what each field means). A file of
 * its own, for the first map that looks there. Whoever imports it has them in the table.
 */
import { addRadars, type INTL_RADARS, reaches } from "./intl";
import { BRAZIL_RADARS } from "./own/brazil";
import { europeSees } from "./own/europe-seen";
import { OWN_BOXES, OWN_MAXZOOM, OWN_MINZOOM, OWN_TILE, ownTileUrl } from "./own/tiles";

/** `20261019172500` (JMA's UTC stamp) ↔ ISO. */
export const jmaStamp = (iso: string) => iso.replace(/[-:T]/g, "").slice(0, 12) + "00";

const FAR: Omit<typeof INTL_RADARS, "eccc"> = {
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

addRadars(FAR);
