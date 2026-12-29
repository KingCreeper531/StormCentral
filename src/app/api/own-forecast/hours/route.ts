import { packedJsonResponse } from "@/lib/server/respond";
import { hoursFrom } from "@/lib/server/worker-answers";
import { askWorker } from "@/lib/server/workers";

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
type Hours = { hours: ReturnType<typeof hoursFrom> };

/** Once for everybody, however many ask: the last answer for five minutes, and after one that failed nobody is asked for one. */
const KEEP_MS = 5 * 60_000;
const AGAIN_MS = 60_000;
let kept: { until: number; hours: Promise<Hours | null> } | null = null;
function lately(): Promise<Hours | null> {
  if (kept && performance.now() < kept.until) return kept.hours;
  const hours = askWorker("forecast", "/hours", { ms: 5_000, most: 300_000 }).then(
    ({ status, body }) => (status === 200 ? { hours: hoursFrom(body) } : null),
    () => null,
  );
  const mine = { until: performance.now() + KEEP_MS, hours };
  kept = mine;
  void hours.then((h) => (h ? undefined : (mine.until = performance.now() + AGAIN_MS)));
  return hours;
}

/** GET /api/own-forecast/hours — how old the run was that our own forecast used, each hour of the last 65 days (forecast-server/log.ts): what it's judged by. */
export async function GET(req: Request) {
  if (!process.env.NEXT_PUBLIC_OWN_FORECAST_FOR) return refuse(404, "This server has no forecast of its own.");
  const hours = await lately();
  return hours ? packedJsonResponse(req, hours, 300) : refuse(503, "Its log can't be had right now.");
}
