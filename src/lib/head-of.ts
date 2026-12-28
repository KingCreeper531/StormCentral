/** Asks our server about an address without getting what's there. Null when nobody answers within `ms`. */
export async function headOf(url: string, ms: number): Promise<Response | null> {
  // Not AbortSignal.timeout(): phones before 2022 have none.
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), ms);
  const answer = await fetch(url, { method: "HEAD", cache: "no-store", signal: stop.signal }).catch(() => null);
  clearTimeout(late);
  return answer;
}
