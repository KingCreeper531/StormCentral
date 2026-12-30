/**
 * The radars outside the US and Canada that the map has (intl.ts says what each field means). A file of its own, for the
 * first map that looks there: intl-load.ts puts them in intl.ts's table, or intl-far.ts for tests.
 */
import { type INTL_RADARS, type IntlRadar, type MapRadarId, reaches, wms } from "./intl";
import { BRAZIL_RADARS } from "./own/brazil";
import { europeSees } from "./own/europe-seen";
import { allInItaly, touchesItaly } from "./own/italy";
import { SEES_KM, SG_RADAR } from "./own/singapore";
import { OWN_BOXES, OWN_MAXZOOM, OWN_MINZOOM, type OwnSourceId, OWN_TILE, ownTileUrl, PAST } from "./own/tiles";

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
  singapore: {
    id: "singapore",
    country: "Singapore",
    agency: "NEA Singapore",
    short: "NEA",
    bounds: OWN_BOXES.singapore,
    sees: (view) => reaches([SG_RADAR], SEES_KM, view),
    mayLag: 60,
    stepMin: 10,
    latencyMin: 5,
    times: "own",
    maxzoom: OWN_MAXZOOM,
    minzoom: OWN_MINZOOM,
    tileSize: OWN_TILE,
    measures: "reflectivity",
    tileUrl: ownTileUrl("singapore"),
  },
  dwd: {
    id: "dwd",
    country: "Germany",
    agency: "Deutscher Wetterdienst",
    short: "DWD",
    bounds: [1.5, 45.5, 17, 56.5],
    stepMin: 5,
    latencyMin: 10,
    // DWD's capabilities take 10–20 s to build; its 5-minute grid is regular.
    times: "grid",
    maxzoom: 9,
    tileSize: 512,
    measures: "reflectivity",
    attribution: "Radar: Deutscher Wetterdienst",
    tileUrl: (iso) => wms("https://maps.dwd.de/geoserver/dwd/wms", "dwd:Niederschlagsradar", "", iso, 512),
  },
  knmi: {
    id: "knmi",
    country: "Netherlands",
    agency: "Royal Netherlands Meteorological Institute",
    short: "KNMI",
    bounds: [0, 48.9, 10.9, 56],
    stepMin: 5,
    latencyMin: 8,
    times: "caps",
    maxzoom: 10,
    tileSize: 512,
    measures: "precipitation rate",
    attribution: "Radar: KNMI",
    tileUrl: (iso) => wms("https://geoservices.knmi.nl/adagucserver?dataset=RADAR", "RAD_NL25_PCP_CM", "radar/nearest", iso, 512),
    capsUrl: "https://geoservices.knmi.nl/adagucserver?dataset=RADAR&service=WMS&version=1.3.0&request=GetCapabilities",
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
const WITH_ITALY: Pick<typeof INTL_RADARS, "italy" | "opera"> = {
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

/** Whoever holds the name of one that isn't on the map still finds it; it just sees nothing. */
const hidden = <T extends IntlRadar>(r: T): T => ({ ...r, sees: () => false });

/**
 * The table for a server that makes these pictures. Germany's and the Netherlands' own services are on the map only where it
 * doesn't make Europe's, which has the same radars, as fine (1 km), in NOAA's colors and without a seam at the border.
 */
export function tableOf(on: readonly OwnSourceId[], italy: boolean): Omit<Record<MapRadarId, IntlRadar & { id: MapRadarId }>, "eccc"> {
  const europe = on.includes("opera");
  const all = { ...FAR, ...WITH_ITALY };
  return {
    opera: !europe ? hidden(FAR.opera) : italy ? all.opera : FAR.opera,
    italy: italy ? all.italy : hidden(all.italy),
    brazil: on.includes("brazil") ? FAR.brazil : hidden(FAR.brazil),
    singapore: on.includes("singapore") ? FAR.singapore : hidden(FAR.singapore),
    dwd: europe ? hidden(FAR.dwd) : FAR.dwd,
    knmi: europe ? hidden(FAR.knmi) : FAR.knmi,
    jma: FAR.jma,
  };
}
