import { googleConfig } from "@/lib/auth/google";

/** Which ways of signing in this server has, besides the password: without its keys a button isn't there. */
export function GET() {
  return Response.json({ google: googleConfig() !== null }, { headers: { "Cache-Control": "no-store" } });
}
