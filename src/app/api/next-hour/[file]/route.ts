import { nextHourFile } from "@/lib/server/next-hour";

/**
 * GET /api/next-hour/1766520611000.bin — the map itself. It has its scan's time in the name and a name never gets other
 * content, so Cloudflare may keep it. It goes out gzipped, as our own radar map's pieces do (api/radar/joined).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const bytes = await nextHourFile((await ctx.params).file);
  if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(bytes, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=3600, s-maxage=86400, immutable" } });
}
