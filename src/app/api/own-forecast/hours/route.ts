import { packedJsonResponse } from "@/lib/server/respond";
import { askWorker } from "@/lib/server/workers";

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** GET /api/own-forecast/hours — how old the run was that our own forecast used, each hour of the last 65 days (forecast-server/log.ts): what it's judged by. */
export async function GET(req: Request) {
  if (!process.env.NEXT_PUBLIC_OWN_FORECAST_FOR) return refuse(404, "This server has no forecast of its own.");
  try {
    const { status, body } = await askWorker("forecast", "/hours", 5_000);
    return status === 200 ? await packedJsonResponse(req, body, 300) : refuse(503, "Its log can't be had right now.");
  } catch {
    return refuse(503, "Our own forecast isn't answering.");
  }
}
