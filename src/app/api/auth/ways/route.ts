import { googleConfig } from "@/lib/auth/google";
import { mailConfigured } from "@/lib/server/mailer";

/** Which ways of signing in this server has, besides the password: without its keys, or a way to send mail, a button isn't there. */
export function GET() {
  return Response.json({ google: googleConfig() !== null, code: mailConfigured() }, { headers: { "Cache-Control": "no-store" } });
}
