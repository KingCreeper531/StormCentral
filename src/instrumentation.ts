/** Next.js runs this once when the server starts, before the first answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // First of all, and only where the server is ours: whoever comes from here on waits until it's ready.
    const open = process.env.VERCEL ? undefined : await import("./lib/server/door").then((door) => door.shut());
    try {
      await start();
    } finally {
      open?.();
    }
  }
}

async function start() {
  const { neverKeepErrors } = await import("./lib/server/edge-errors");
  neverKeepErrors();
  const { onlyKeepPieces } = await import("./lib/server/pages");
  onlyKeepPieces();
  if (process.env.VERCEL) return; // the rest is for a server of our own
  const { startPush } = await import("./lib/server/push/watch");
  startPush();
  const { watchServer } = await import("./lib/server/own-trouble");
  watchServer();
  // Only makes the server faster: if any of it can't start, Next.js answers everything, as it would without.
  try {
    const { answerFirst } = await import("./lib/server/shed");
    answerFirst(await import("./lib/server/visitors"), await import("./lib/server/direct"));
    const { sendPacked } = await import("./lib/server/packed");
    sendPacked();
    const { askTheTime } = await import("./lib/feeds/upstream");
    askTheTime().catch(() => {}); // the first warnings bring it too
    if (!process.env.ON_DEMAND) {
      const { keepReady } = await import("./lib/server/ready");
      const ready = keepReady();
      const { readInQuiet } = await import("./lib/server/place-search");
      readInQuiet();
      await ready;
    }
  } catch (err) {
    console.error("[start] going on without the quick answers:", err instanceof Error ? err.message : err);
  }
}
