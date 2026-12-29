import { STAND_IN_OLDEST_MS } from "@/lib/own-forecast";
import { packedJsonResponse } from "@/lib/server/respond";
import { forecastFrom } from "@/lib/server/worker-answers";
import { askWorker, isRecent } from "@/lib/server/workers";

/**
 * It answers in some 20 ms, from the second server in some 200. As long as the page gives Open-Meteo before it asks that
 * again (`AGAIN_MS` in lib/forecast-load.ts); by then it has asked the next source anyway.
 */
const WAIT_MS = 2_000;
/** Answers waited for at a time: the server's own line is long enough for these, and the app's other work goes on. */
const AT_ONCE = 200;
let waiting = 0;
/** When that was last written down. */
let told = 0;

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** When the run in use began, and nothing else: the list of sources asks before it offers ours. The same for every place, so it can be kept. */
async function lastRun() {
  const { body } = await askWorker("forecast", "/status", { ms: WAIT_MS, most: 100_000 });
  const run = (body as { run?: unknown } | null)?.run;
  const began = new Date(typeof run === "string" ? run : NaN);
  if (Number.isNaN(began.getTime())) return refuse(503, "No recent run.");
  return Response.json({ run: began.toISOString() }, { headers: { "Cache-Control": "public, max-age=300" } });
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
    const { status, body } = await askWorker("forecast", `/forecast?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { ms: WAIT_MS, most: 100_000 });
    if (status !== 200) return refuse(status, "No forecast of our own for this place right now.");
    // The server looks itself, by its own clock. This is the app's.
    if (!isRecent((body as { run?: unknown } | null)?.run, STAND_IN_OLDEST_MS)) return refuse(503, "Our own forecast is too old.");
    const forecast = forecastFrom(body, lat, lon);
    if (!forecast) {
      // Without the place: where people look is nobody's business.
      const now = Date.now();
      if (now - told > 3_600_000) {
        told = now;
        console.error("[own-forecast] an answer that can't be weather was left out");
      }
      return refuse(503, "Our own forecast isn't right.");
    }
    return await packedJsonResponse(req, forecast, 300);
  } catch {
    return refuse(503, "Our own forecast isn't answering.");
  } finally {
    waiting--;
  }
}
