import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, upstreamText } from "./upstream";

/**
 * Street addresses → coordinates, from the U.S. Census Bureau's geocoder (free, no key, public domain).
 * Town and city names are searched with Open-Meteo's geocoder (searchPlaces) instead: the Census one
 * only knows street addresses.
 */
export interface AddressMatch {
  /** The address as the Census Bureau matched it ("1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500"). */
  address: string;
  lat: number;
  lon: number;
}

export interface AddressResponse {
  matches: AddressMatch[];
}

const CENSUS = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";

/** A query that looks like a street address: a house number and a street name. */
export const looksLikeAddress = (q: string) => /^\s*\d+[a-z]?\s+\S+.*\s\S/i.test(q);

/** "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500" → "1600 Pennsylvania Ave NW, Washington, DC, 20500". */
export function titleCase(address: string): string {
  return address
    .toLowerCase()
    .replace(/\b([a-z])([a-z]*)/g, (w, a: string, rest: string) => (/^(ne|nw|se|sw|n|s|e|w)$/.test(w) ? w.toUpperCase() : a.toUpperCase() + rest))
    .replace(/, ([a-z]{2}), (\d{5})/i, (_, st: string, zip: string) => `, ${st.toUpperCase()}, ${zip}`);
}

/** The geocoder's JSON → matches (at most 5; junk skipped). */
export function parseCensusMatches(raw: unknown): AddressMatch[] {
  const list = (raw as { result?: { addressMatches?: unknown } })?.result?.addressMatches;
  if (!Array.isArray(list)) return [];
  const out: AddressMatch[] = [];
  for (const m of list as {
    matchedAddress?: unknown;
    coordinates?: { x?: unknown; y?: unknown };
  }[]) {
    const lat = Number(m?.coordinates?.y);
    const lon = Number(m?.coordinates?.x);
    if (typeof m?.matchedAddress !== "string" || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    out.push({ address: m.matchedAddress, lat, lon });
    if (out.length >= 5) break;
  }
  return out;
}

/** GET /api/address?q=: a U.S. street address's coordinates. */
export const addressFeed: Feed<AddressResponse> = {
  path: "/api/address",
  maxAge: 86_400,
  async load(sp) {
    const q = (sp.get("q") ?? "").replace(/\s+/g, " ").trim();
    if (q.length < 5 || q.length > 200) throw badParams("q must be an address (5 to 200 characters)");
    return cached(`address:${q.toLowerCase()}`, 86_400_000, async () => {
      // The geocoder sends no CORS headers: the phone's native HTTP in the Android app.
      const text = await upstreamText(`${CENSUS}?address=${encodeURIComponent(q)}&benchmark=Public_AR_Current&format=json`, { timeoutMs: 15_000, noCors: true });
      return { matches: parseCensusMatches(JSON.parse(text)) };
    });
  },
};
