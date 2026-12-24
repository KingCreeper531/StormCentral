const CARTO = /^https:\/\/([\w-]+\.)*basemaps\.cartocdn\.com\//;

/** The address with the base map company's key on it, for its own servers only. Without a key it stays as it is. */
export function withBasemapKey(url: string, key: string | undefined): string {
  if (!key || !CARTO.test(url) || /[?&]key=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`;
}
