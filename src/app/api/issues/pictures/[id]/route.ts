import { getSessionUser } from "@/lib/auth/session";
import { readPicture } from "@/lib/server/issues-repo";

/** A report's picture: for everybody once it was let through, before that for moderators. Taken back, it's gone everywhere within five minutes. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const nothing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f-]{36}$/.test(id)) return nothing();
  let cache = "public, max-age=300, s-maxage=300";
  let p = await readPicture(id, false);
  if (!p) {
    const user = await getSessionUser();
    if (!user?.moderator) return nothing();
    cache = "private, no-store";
    p = await readPicture(id, true);
  }
  if (!p) return nothing();
  return new Response(new Uint8Array(p.bytes), {
    headers: { "Content-Type": p.mime, "Cache-Control": cache, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
  });
}
