import type { StyleSpecification } from "maplibre-gl";
import { takeEarly } from "../early";
import { withBasemapKey } from "./basemap-key";

const BASEMAP_KEY = process.env.NEXT_PUBLIC_CARTO_KEY;

/** The basemaps' styles as they came, by address: the next map of that look has it at once. */
const styles = new Map<string, StyleSpecification>();
export async function loadStyle(url: string, signal: AbortSignal): Promise<StyleSpecification> {
  const kept = styles.get(url);
  if (kept) return kept;
  const address = withBasemapKey(url, BASEMAP_KEY);
  const res = (await takeEarly(address, signal)) ?? (await fetch(address, { signal }));
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const style = (await res.json()) as StyleSpecification;
  if (!Array.isArray(style?.layers) || !style.sources) throw new Error(`No map style at ${url}`);
  styles.set(url, style);
  return style;
}
