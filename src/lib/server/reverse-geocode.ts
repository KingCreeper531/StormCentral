import "server-only";
import { USER_AGENT } from "../feeds/upstream";
import { withTimeout } from "../api/http";
import { civilName } from "../place-name";
import { ownPlaceName } from "./place-search";

/**
 * Town name for a report's coordinates, e.g. "Moore, OK", from our own outlines (place-search.ts).
 * Only when those can't be read, from OpenStreetMap's Nominatim (free; its policy asks for a real User-Agent and light
 * use, which one lookup per report is), which gets the position to about a kilometre. Null when it can't find one in time.
 */
export async function placeNameAt(lat: number, lon: number): Promise<string | null> {
  const own = await ownPlaceName({ lat, lon }).catch(() => null);
  if (own) return own.slice(0, 80);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" }, signal: withTimeout(undefined, 4000) });
    if (!res.ok) return null;
    const a = ((await res.json()) as { address?: Record<string, string> }).address ?? {};
    const town = a.city || a.town || a.village || a.hamlet;
    // Only a township: say which county's, since many share a name ("Wayne Township, Noble County").
    const civil = !town && a.municipality ? civilName(a.municipality) : null;
    const name = town || (civil ? (civil.township && a.county ? `${civil.name}, ${a.county}` : civil.name) : a.county);
    if (!name) return null;
    const region = a["ISO3166-2-lvl4"]?.split("-")[1] ?? a.state;
    return (region ? `${name}, ${region}` : name).slice(0, 80);
  } catch {
    return null;
  }
}
