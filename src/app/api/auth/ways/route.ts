import { googleConfig } from "@/lib/auth/google";
import { passkeysHere } from "@/lib/auth/passkeys";
import { mailConfigured } from "@/lib/server/mailer";

/** Which ways of signing in this server has, besides the password: without its keys, or a way to send mail, a button isn't there. */
export async function GET() {
  return Response.json({ google: googleConfig() !== null, code: mailConfigured(), passkeys: (await passkeysHere())?.origin ?? null }, { headers: { "Cache-Control": "no-store" } });
}
