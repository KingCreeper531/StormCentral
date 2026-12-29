import { packedJsonResponse } from "@/lib/server/respond";

/** The forecast server beside the app (forecast-server/, vps/setup.sh): only reachable from this machine. */
const SERVER = process.env.OWN_FORECAST_SERVER ?? "http://127.0.0.1:8090";
/** It answers in some 20 ms. One that takes this long won't, and whoever asks has the National Weather Service next. */
const WAIT_MS = 4_000;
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
    const res = await fetch(`${SERVER}/forecast?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
    const body = (await res.json()) as object;
    return res.ok ? await packedJsonResponse(req, body, 300) : refuse(res.status, "No forecast of our own for this place right now.");
  } catch {
    return refuse(503, "Our own forecast isn't answering.");
  } finally {
    waiting--;
  }
}
