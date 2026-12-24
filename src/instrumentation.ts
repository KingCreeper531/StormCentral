/** Next.js runs this once when the server starts, before the first answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { neverKeepErrors } = await import("./lib/server/edge-errors");
    neverKeepErrors();
    const { onlyKeepPieces } = await import("./lib/server/pages");
    onlyKeepPieces();
    if (process.env.VERCEL) return; // the rest is for a server of our own
    // Only makes the server faster: if any of it can't start, Next.js answers everything, as it would without.
    try {
      const { answerFirst } = await import("./lib/server/shed");
      answerFirst(await import("./lib/server/visitors"), await import("./lib/server/direct"));
      const { sendPacked } = await import("./lib/server/packed");
      sendPacked();
      const { askTheTime } = await import("./lib/feeds/upstream");
      askTheTime().catch(() => {}); // the first warnings bring it too
    } catch (err) {
      console.error("[start] going on without the quick answers:", err instanceof Error ? err.message : err);
    }
    // Unpacked now, not while the first person searching waits.
    if (process.env.NODE_ENV === "production") void import("./lib/server/place-search").then((m) => m.warmPlaceSearch()).catch((err) => console.error("[places]", err));
  }
}
