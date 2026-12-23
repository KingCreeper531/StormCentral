import { after } from "next/server";
import { databaseState } from "@/lib/db/status";
import { joinedHealth } from "@/lib/server/joined";

/**
 * Runs a look at the database once the answer is out. Vercel has to be told to wait for it, or it freezes the function
 * halfway. Our own server mustn't wait: when an update stops it, it has closed its door already, and visitors would be
 * turned away until a database that says nothing is given up on.
 */
const later = (look: () => Promise<void>) => after(process.env.VERCEL ? look : () => void look());

/**
 * For uptime checks and the failover watcher (vps/failover.sh): answers as
 * long as the server is up, without waiting for the database or any upstream,
 * and says which deployment answered.
 *
 * `ok` is about the server alone. A dead database is reported beside it, never
 * in it: radar and warnings work without one, and a backup copy shares the same
 * database, so rolling back or moving visitors there wouldn't help. The same goes for `joined`, our own radar map (left
 * out where it isn't installed): without it the app shows NOAA's.
 */
export function GET() {
  return Response.json(
    {
      ok: true,
      host: process.env.VERCEL ? "vercel" : "server",
      version: process.env.DEPLOYMENT_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      database: databaseState(later),
      joined: joinedHealth(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
