/** In the address of a page that loads itself again for a newer version (lib/newer-version.ts), and out of it again at once. */
export const VERSION_PARAM = "version";

export function withoutVersion(address: string): string {
  const url = new URL(address);
  url.searchParams.delete(VERSION_PARAM);
  return url.pathname + url.search + url.hash;
}

/** Where a tab notes down the version it has loaded itself again for: once each, whatever came of it. */
export const TRIED = "stormcentral:newer";

/** In a page of that version it has worked. Its address may still bring the old page back later, from Cloudflare's copy: then it's to be done again. */
export function forgetTried(own: string | undefined): void {
  try {
    if (own && sessionStorage.getItem(TRIED) === own) sessionStorage.removeItem(TRIED);
  } catch {
    /* nothing can be noted down here, so nothing is done either */
  }
}
