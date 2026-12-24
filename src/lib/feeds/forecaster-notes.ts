import { parseAfd, type ParsedAfd } from "../afd";
import { HttpError } from "../api/http";
import { nwsPoint } from "../nws-point";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";
import { trueNow } from "./true-time";

const NWS = "https://api.weather.gov";

export interface ForecasterNotesResponse extends ParsedAfd {
  /** Three-letter NWS office id, e.g. "PBZ". */
  office: string;
  issued: string;
  /** The full product on weather.gov. */
  url: string;
}

/**
 * `lat` & `lon`: the latest Area Forecast Discussion from the NWS office
 * that forecasts for the point (US only; 404 elsewhere).
 */
export const forecasterNotesFeed: Feed<ForecasterNotesResponse> = {
  path: "/api/forecaster-notes",
  maxAge: 900,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const { cwa: office } = await nwsPoint(p.lat, p.lon).catch((err) => {
      // weather.gov answers 404 outside the US.
      if (err instanceof HttpError && err.status === 404) throw new HttpError("Forecaster notes are only available in the US", 404);
      throw err;
    });
    if (!office || !/^[A-Z]{3}$/.test(office)) throw new HttpError("No NWS office for this location", 404);
    return cached(`afd:${office}`, 10 * 60_000, async () => {
      const product = await upstreamJson<{ productText?: string; issuanceTime?: string }>(`${NWS}/products/types/AFD/locations/${office}/latest`);
      if (!product.productText) throw new HttpError("Empty forecast discussion", 502);
      return {
        office,
        issued: product.issuanceTime ?? new Date(trueNow()).toISOString(),
        url: `https://forecast.weather.gov/product.php?site=${office}&issuedby=${office}&product=AFD`,
        ...parseAfd(product.productText),
      };
    });
  },
};
