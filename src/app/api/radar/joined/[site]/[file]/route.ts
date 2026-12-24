import { joinedPiece } from "@/lib/server/joined";

/**
 * GET /api/radar/joined/JKL/1766520611000-2882343476.bin — one radar's cleaned scan (lib/radar/joined.ts). A name never
 * gets other content: Cloudflare may keep it for a year. Browsers let go of it after a day; nobody loops back further.
 *
 * The file goes out gzipped, as it is on the disk, and whoever asked unpacks it. It can't go as a gzipped answer that
 * browsers unpack by themselves: Next leaves out the header that would tell them (Content-Encoding).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ site: string; file: string }> }) {
  const { site, file } = await ctx.params;
  const bytes = await joinedPiece(site, file);
  // It may be gone, or not there yet: never kept, or a piece that comes a moment later would stay missing.
  if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(bytes, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable" } });
}
