/** Requests that try again by themselves: a slow or broken connection is no reason to stop a build of hours. */

const TRIES = 7;
const TIMEOUT_MS = 180_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The server's answer won't change by asking again. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`${status} for ${url}`);
  }
}

/** Waits 1, 2, 4 … 32 seconds between tries, about a minute in all. */
export async function again<T>(what: () => Promise<T>, tries = TRIES, firstWait = 1000): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await what();
    } catch (err) {
      if (err instanceof Refused || i >= tries - 1) throw err;
      await wait(firstWait * 2 ** i * (0.75 + Math.random() / 2));
    }
  }
}

/** One request. An answer that says no for good is thrown as Refused, any other bad one as an Error. */
export async function ask(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.ok) return res;
  void res.body?.cancel();
  if (res.status >= 500 || res.status === 429 || res.status === 408) throw new Error(`${res.status} for ${url.split("?")[0]}`);
  throw new Refused(res.status, url.split("?")[0]!);
}

export const getBytes = (url: string, offset: number, length: number): Promise<Uint8Array> =>
  again(async () => {
    const res = await ask(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    const bytes = new Uint8Array(await res.arrayBuffer());
    // A file shorter than its first 16 KB is fine; a piece from the middle has to be whole.
    if (res.status !== 206 || (bytes.length !== length && offset > 0)) throw new Error(`${bytes.length} of ${length} bytes from ${url}`);
    return bytes;
  });
