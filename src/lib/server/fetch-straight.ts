/**
 * `fetch` that goes nowhere else than where it's sent: an answer that sends it on is refused, unread.
 *
 * Not with `redirect: "error"`, which does the same and loses the time limit: in Node 22 a `signal` counts for nothing
 * once the answer has begun and memory was cleared since, and a server that sends a byte now and then holds the question
 * for ever. The same goes for a signal inside a `Request`, in Node 24 too. limits-hold.test.ts tries it, and lets
 * neither back in.
 */
export async function fetchStraight(url: string, init: Omit<RequestInit, "redirect">): Promise<Response> {
  const res = await fetch(url, { ...init, redirect: "manual" });
  // (304 is "the same as before", for who asked that.)
  if (res.status >= 300 && res.status < 400 && res.status !== 304) {
    void res.body?.cancel().catch(() => {});
    throw new TypeError(`sent on to somewhere else (${res.status})`);
  }
  return res;
}
