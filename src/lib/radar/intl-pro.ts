/** The radar pictures of other countries that the Pro page has as products of their own, beside the map's (intl.ts): Germany's, whose radars Europe's has too. DWD's terms (dwd.de/copyright, read December 28, 2026): all its freely available geodata services under CC BY 4.0, with its name. */
import { INTL_RADARS, type IntlRadar, type IntlRadarId, wms } from "./intl";
import { FAR } from "./intl-table";

/** Italy's is on the map only, where its credit and license stand beside it. */
export type ProRadarId = Exclude<IntlRadarId, "italy">;

export const PRO_RADARS: Record<ProRadarId, IntlRadar> = {
  eccc: INTL_RADARS.eccc,
  ...FAR,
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
};

export const isProRadarId = (v: unknown): v is ProRadarId => typeof v === "string" && Object.hasOwn(PRO_RADARS, v);
