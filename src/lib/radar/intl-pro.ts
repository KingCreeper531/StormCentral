/** The radar pictures of other countries that the Pro page has as products of their own, beside the map's (intl.ts): Europe's has the same radars in it. */
import { INTL_RADARS, type IntlRadar, type IntlRadarId, wms } from "./intl";

export const PRO_RADARS: Record<IntlRadarId, IntlRadar> = {
  ...INTL_RADARS,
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
};

export const isProRadarId = (v: unknown): v is IntlRadarId => typeof v === "string" && Object.hasOwn(PRO_RADARS, v);
