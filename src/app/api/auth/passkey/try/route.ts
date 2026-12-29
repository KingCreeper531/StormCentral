import { passkeyMode, TRY_COOKIE } from "@/lib/auth/passkeys";
import { setBriefCookie } from "@/lib/auth/session";

/** From /login?try=passkeys: this browser has them from now on, while the server says "try". With ?off it hasn't any more. */
export async function GET(req: Request) {
  if (passkeyMode() !== "try") return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  await setBriefCookie(TRY_COOKIE, new URL(req.url).searchParams.has("off") ? null : "passkeys", 90 * 24 * 60);
  return new Response(null, { status: 303, headers: { Location: "/login", "Cache-Control": "no-store" } });
}
