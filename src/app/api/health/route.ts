import { loadavg } from "node:os";
import { after } from "next/server";
import { databaseState } from "@/lib/db/status";
import { pushState } from "@/lib/server/push/watch";
import { clockState } from "@/lib/feeds/true-time";
import { joinedHealth } from "@/lib/server/joined";
import { mailState } from "@/lib/server/mailer";
import { nextHourHealth } from "@/lib/server/next-hour";
import { issueChores } from "@/lib/server/issues-mail";
import { reportsState } from "@/lib/server/turnstile";
import { serverState } from "@/lib/server/own-trouble";
import { workersHealth } from "@/lib/server/workers";
import { radarHealth } from "@/lib/server/own-radar/from";
import { questionRefused, weatherServiceState } from "@/lib/feeds/weather-service";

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
 * database, so rolling back or moving visitors there wouldn't help. The same goes for `push`, the watcher that wakes
 * phones for warnings (the backup copy never sends any), and for `joined`, our own radar map (left out where it isn't
 * installed): without it the app shows NOAA's. `nextHour`, the chance for the next hour, is the same. `ownRadar`: the
 * radar pictures it makes of other countries' data, only while somebody looks there. (Where the second
 * server makes them it stands under `workers`.)
 *
 * `workers`: where each program that works for the app runs, whether it answers and how old its newest result is
 * (lib/server/workers.ts). Without one, too, all is well with this server.
 * `clock`: whether this server's own is right, or by how many seconds it isn't (lib/feeds/true-time.ts).
 * `weather`: whether the weather service answers it (lib/feeds/weather-service.ts). vps/trouble-tells.sh tells the owner.
 * `mail`: "refused" once the mailbox that sends codes and links has refused several in an hour or the last few (lib/server/mailer.ts), without
 * saying whose, and "sending" once one has gone out; left out where there is none, and while that isn't known, as after every
 * start. Told by the same script.
 * `server`: "look" when somebody should have a look at our own server itself (lib/server/own-trouble.ts), without saying what
 * for; left out where nothing notes that, and while it may pass by itself.
 * `reports`: whether somebody can write one on the website's Reports page ("open"), or why not: "no-keys" (Turnstile's), "nobody"
 * (MODERATORS names nobody who could read it).
 * `load`: how busy the machine is, all its processors together, over the last minute, five and fifteen: whoever adds
 * work to the server reads here first what's left. Not on Vercel, where it says nothing.
 * `weatherQuestion`: only there, as "refused", while the weather service no longer takes our question for a place's
 * alerts as we ask it, and only the point alone still works (`askPoint` in lib/feeds/alerts.ts): the question needs a look.
 * `weatherList`: the same for the country's storm warnings, which it now gives only without their names (`askCountry`).
 */
export function GET() {
  // What the website's reports need done now and then, also on a day when nobody writes one. (The backup copy leaves it to our server.)
  if (!process.env.VERCEL) void issueChores().catch(() => {});
  return Response.json(
    {
      ok: true,
      host: process.env.VERCEL ? "vercel" : "server",
      version: process.env.DEPLOYMENT_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      database: databaseState(later),
      push: pushState(),
      joined: joinedHealth(),
      nextHour: nextHourHealth(),
      workers: workersHealth(later),
      ownRadar: radarHealth(),
      clock: clockState(),
      weather: weatherServiceState(),
      mail: mailState(),
      server: serverState(),
      reports: reportsState(),
      ...(!process.env.VERCEL && { load: loadavg().map((n) => Math.round(n * 100) / 100) }),
      ...(questionRefused("place") && { weatherQuestion: "refused" }),
      ...(questionRefused("country") && { weatherList: "refused" }),
    },
    // Read by public/offline.html too, which has another address in the Android app and asks the backup copy as well.
    { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
  );
}
