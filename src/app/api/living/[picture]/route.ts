import { readPictureName } from "@/lib/living/now";
import { livingPicture } from "@/lib/server/living";

/** GET /api/living/snow-1798416000-1024.png — one picture of the ground. Its name says of when, so Cloudflare may keep it for good. The Android app asks from an address of its own. */
export async function GET(_req: Request, ctx: { params: Promise<{ picture: string }> }) {
  const asked = readPictureName((await ctx.params).picture);
  const bytes = asked && (await livingPicture(asked.part, asked.time, asked.width, asked.piece));
  if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=0, s-maxage=30", "Access-Control-Allow-Origin": "*" } });
  return new Response(bytes, { headers: { "Content-Type": "image/png", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=172800, s-maxage=2592000, immutable" } });
}
