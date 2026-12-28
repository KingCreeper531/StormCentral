import type { BasemapId } from "./style";

/** Style URL: MapTiler's when a key is configured, otherwise CARTO's free basemaps. */
export function basemapUrl(id: Exclude<BasemapId, "auto">, maptilerKey?: string): string {
  if (maptilerKey) return `https://api.maptiler.com/maps/${id === "streets" ? "streets-v2" : `dataviz-${id}`}/style.json?key=${maptilerKey}`;
  const name = id === "dark" ? "dark-matter" : id === "light" ? "positron" : "voyager";
  return `https://basemaps.cartocdn.com/gl/${name}-gl-style/style.json`;
}

const CARTO = /^https:\/\/([\w-]+\.)*basemaps\.cartocdn\.com\//;

/** The address with the base map company's key on it, for its own servers only. Without a key it stays as it is. */
export function withBasemapKey(url: string, key: string | undefined): string {
  if (!key || !CARTO.test(url) || /[?&]key=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`;
}
