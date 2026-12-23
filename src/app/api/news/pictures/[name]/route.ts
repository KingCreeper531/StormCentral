import { OWN_PICTURE_NAME } from "@/lib/feeds/news-pictures";
import { OWN_STORIES_URL } from "@/lib/feeds/news";
import { USER_AGENT } from "@/lib/feeds/upstream";

/**
 * The pictures kept with Storm Central's stories (stories/pictures.ts), handed out from here so the browser asks no
 * other site and Cloudflare keeps a copy. A name is made from what the picture shows and when, so it never means
 * another picture: browsers may keep it.
 */
const PICTURES = OWN_STORIES_URL.replace(/stories-data\/[^/]+$/, "stories-pictures/");
const MAX_BYTES = 2_000_000;

const text = (b: Uint8Array, from: number) => String.fromCharCode(...b.subarray(from, from + 4));
const none = (status: number, cache: string) => new Response(null, { status, headers: { "Cache-Control": cache } });

export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!OWN_PICTURE_NAME.test(name)) return none(404, "public, max-age=3600");
  try {
    const res = await fetch(PICTURES + name, { cache: "no-store", headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(12_000) });
    if (res.status === 404) return none(404, "public, max-age=60");
    if (!res.ok) return none(502, "no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES || text(bytes, 0) !== "RIFF" || text(bytes, 8) !== "WEBP") return none(502, "no-store");
    return new Response(bytes, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=2592000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return none(502, "no-store");
  }
}
