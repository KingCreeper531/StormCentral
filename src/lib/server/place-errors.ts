import "server-only";

const NO_STORE = { "Cache-Control": "no-store" };

export const tooMany = (retryAfterSec: number) => Response.json({ error: "Too many searches. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(retryAfterSec) } });

/** What went wrong with the files goes in the server's log; the answer doesn't tell where they lie. */
export function placesUnavailable(err: unknown) {
  console.error("[places]", err);
  return Response.json({ error: "The place search isn't available right now." }, { status: 503, headers: NO_STORE });
}
