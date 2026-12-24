/** Next.js runs this once when the server starts, before the first answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { neverKeepErrors } = await import("./lib/server/edge-errors");
    neverKeepErrors();
    const { sendPacked } = await import("./lib/server/packed");
    sendPacked();
    const { answerFirst } = await import("./lib/server/shed");
    answerFirst(await import("./lib/server/visitors"), await import("./lib/server/direct"));
  }
}
