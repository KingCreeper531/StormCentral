import { packedJsonResponse } from "@/lib/server/respond";
import { storeForecast } from "@/lib/server/store-forecast";

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** GET /api/store-forecast?lat=&lon= — the forecast that stands in outside the US, where NEXT_PUBLIC_STORE_FORECAST turns it on. */
export async function GET(req: Request) {
  if (process.env.NEXT_PUBLIC_STORE_FORECAST !== "on") return refuse(404, "This server has no such forecast.");
  const params = new URL(req.url).searchParams;
  const [lat, lon] = ["lat", "lon"].map((k) => Number(params.get(k) || NaN)) as [number, number];
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return refuse(400, "lat and lon are needed.");
  const answer = await storeForecast(lat, lon);
  return answer ? packedJsonResponse(req, answer, 300) : refuse(503, "This can't be had right now.");
}
