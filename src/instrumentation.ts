/** Next.js runs this once when the server starts, before the first answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { neverKeepErrors } = await import("./lib/server/edge-errors");
    neverKeepErrors();
    // Unpacked now, not while the first person searching waits. Vercel's short-lived functions would each do it for nothing.
    if (process.env.NODE_ENV === "production" && !process.env.VERCEL) void import("./lib/server/place-search").then((m) => m.warmPlaceSearch()).catch((err) => console.error("[places]", err));
  }
}
