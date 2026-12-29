/**
 * The radar pictures of other countries, made on the second server: what src/lib/server/own-radar/ does inside the app, for
 * an app that has this one's address (own-radar/from.ts). Only the app's server asks, and tells nothing of who looks or
 * where they are. It works while somebody looks at one of these countries, and nothing is written to the disk.
 *
 *   GET /status                             how it's doing; `run`: the time of the newest picture somebody asked about;
 *                                           `resting`: it makes none for now, by order of the server (REST_FILE);
 *                                           `cannot`: why it can make none
 *   GET /times?src=opera&minutes=60&now=…   when there are pictures, in ms; `now`: the app's time, which is the right one
 *   GET /try                                for vps/: whether it can make a picture here (`made`), and has one of Europe's (`real`)
 *   GET /tile/opera/20261228T1940/6/32/22.png   200 with a PNG, 204 nothing on it, 404 no such picture, 503 not now
 */
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { madeTile, readTile } from "../src/lib/server/own-radar/answer";
import { cannotMake, isOn, ownPicture, ownRadarHealth, ownTimes, tryOut } from "../src/lib/server/own-radar/service";
import { setClock } from "../src/lib/feeds/true-time";
import { isOwnSource, OWN_SOURCES } from "../src/lib/radar/own/tiles";

/**
 * Nobody tells this server when its clock is wrong, and an hour slow it would leave out the newest pictures without a word.
 * The app's is compared with other services' (true-time.ts), so that one counts.
 */
function goBy(now: number) {
  const off = now - Date.now();
  if (now > 0 && Number.isFinite(off)) setClock(Math.abs(off) > 30_000 ? off : 0, true);
}

/** While this file is there the program rests: something else on the server needs the room. Whoever decides that makes it and takes it away again. */
const REST_FILE = () => process.env.RADAR_REST_FILE || "/run/stormcentral-europe-rests";
export const resting = () => existsSync(REST_FILE());

/** Always an answer: silence would count as this server being away (src/lib/server/workers.ts). The list comes meanwhile, for the next one. */
const TIMES_MS = 10_000;
const REAL_MS = 30_000;

export function radarServer(): Server {
  const server = createServer((req, res) => {
    const say = (status: number, body?: object | Uint8Array) => {
      if (res.destroyed) return;
      const bytes = body instanceof Uint8Array;
      res.writeHead(status, { "Cache-Control": "no-store", ...(body && { "Content-Type": bytes ? "image/png" : "application/json" }) });
      res.end(bytes ? body : body && JSON.stringify(body));
    };
    const answer = async () => {
      if (req.method !== "GET") return say(405);
      const { pathname, searchParams } = new URL(req.url ?? "/", "http://radar");
      if (resting()) return pathname === "/status" || pathname === "/try" ? say(200, { ok: true, run: null, resting: true, memoryMb: Math.round(process.memoryUsage().rss / 2 ** 20) }) : say(503);
      if (pathname === "/status") {
        const radar = ownRadarHealth();
        const run = Object.values(radar ?? {}).flatMap((r) => r.newest ?? []).sort().at(-1) ?? null;
        const cannot = cannotMake();
        return say(200, { ok: !cannot, ...(cannot && { cannot }), run, on: OWN_SOURCES.filter(isOn), radar, memoryMb: Math.round(process.memoryUsage().rss / 2 ** 20) });
      }
      if (pathname === "/try") {
        const wrong = await tryOut();
        // Whoever asks waits a minute, and mustn't take a good version back because the sources hang.
        const late = new Promise<boolean>((done) => setTimeout(() => done(false), REAL_MS).unref());
        const real = await Promise.race([ownTimes("opera", 60).then(async (all) => !!(await ownPicture("opera", all.at(-1)!))).catch(() => false), late]);
        return say(200, { made: !wrong, ...(wrong && { wrong }), real });
      }
      if (pathname === "/times") {
        goBy(Number(searchParams.get("now")));
        const src = searchParams.get("src");
        const minutes = Number(searchParams.get("minutes"));
        if (!isOwnSource(src) || !isOn(src) || !(minutes >= 10 && minutes <= 250)) return say(404);
        const late = new Promise<never>((_, no) => setTimeout(() => no(new Error(`${src}: no list in time`)), TIMES_MS).unref());
        return say(200, { times: await Promise.race([ownTimes(src, minutes), late]) });
      }
      const [, what, src, time, z, x, y, more] = pathname.split("/");
      const q = what === "tile" && src && time && z && x && y && more === undefined ? readTile({ src, time, z, x, y }) : null;
      if (!q) return say(404);
      const png = await madeTile(q);
      return png === "none" ? say(404) : png ? say(200, png) : say(204);
    };
    answer().catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      say(503);
    });
  });
  // The app keeps its connections open between tiles; longer than it does, or one would be closed under a question.
  server.keepAliveTimeout = 65_000;
  return server;
}
