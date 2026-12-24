/** In the address of a page that loads itself again for a newer version (lib/newer-version.ts), and out of it again at once. */
export const VERSION_PARAM = "version";

export function withoutVersion(address: string): string {
  const url = new URL(address);
  url.searchParams.delete(VERSION_PARAM);
  return url.pathname + url.search + url.hash;
}
