import { STAND_IN_OLDEST_MS } from "@/lib/own-forecast";
import { packedJsonResponse } from "@/lib/server/respond";
import { askWorker, isRecent } from "@/lib/server/workers";

/**
 * It answers in some 20 ms, from the second server in some 200. As long as the page gives Open-Meteo before it asks that
 * again (`AGAIN_MS` in lib/forecast-load.ts); by then it has asked the next source anyway.
 */
const WAIT_MS = 2_000;
/** Answers waited for at a time: the server's own line is long enough for these, and the app's other work goes on. */
const AT_ONCE = 200;
let waiting = 0;

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** When the run in use began, and nothing else: the list of sources asks before it offers ours. The same for every place, so it can be kept. */
async function lastRun() {
  const { run } = (await (await fetch(`${SERVER}/status`, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" })).json()) as { run?: unknown };
  if (typeof run !== "string") return refuse(503, "No recent run.");
  return Response.json({ run }, { headers: { "Cache-Control": "public, max-age=300" } });
}

/** GET /api/own-forecast?lat=&lon= — our own US forecast (lib/own-forecast), where NEXT_PUBLIC_OWN_FORECAST_FOR turns it on. With ?run alone: when its run began. */
export async function GET(req: Request) {
  if (!process.env.NEXT_PUBLIC_OWN_FORECAST_FOR) return refuse(404, "This server has no forecast of its own.");
  const params = new URL(req.url).searchParams;
  if (params.has("run")) return lastRun().catch(() => refuse(503, "Our own forecast isn't answering."));
  const [lat, lon] = ["lat", "lon"].map((k) => Number(params.get(k) || NaN)) as [number, number];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return refuse(400, "lat and lon are needed.");
  if (waiting >= AT_ONCE) return refuse(503, "Too many at once.");
  waiting++;
  try {
    const { status, body } = await askWorker("forecast", `/forecast?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, WAIT_MS);
    if (status !== 200) return refuse(status, "No forecast of our own for this place right now.");
    // The server looks itself, by its own clock. This is the app's.
    if (!isRecent((body as { run?: unknown } | null)?.run, STAND_IN_OLDEST_MS)) return refuse(503, "Our own forecast is too old.");
    return await packedJsonResponse(req, body, 300);
  } catch {
    return refuse(503, "Our own forecast isn't answering.");
  } finally {
    waiting--;
  }
}
