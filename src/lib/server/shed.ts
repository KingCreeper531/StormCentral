import { Server, type IncomingMessage, type ServerResponse } from "node:http";
import { performance, type EventLoopUtilization } from "node:perf_hooks";

/**
 * What gives way when more people come than this server can answer. Every request takes a turn of one processor, so with
 * too many of them all wait, the warnings behind the rest. Then the extras below are turned away at once ("try again in a
 * few seconds", which the app does), beyond the few there is room for. Everything else is never turned away here:
 * the page, warnings, storm cells, radar, whatever a new route is about.
 */
const EXTRAS = /^\/(api\/(posts|comments|auth|account|settings|activity|flags|blocks|moderation|community|chasers|chaser-streams|spotter-warnings|media|news|gis|webcams|gnss|live-drawing|aviation|address|storm-history|climate)|u|community|news|settings|moderation)(\/|\?|$)/;

/** This many extras at a time still get their turn. */
const EXTRAS_AT_ONCE = 24;
/** How much of the last moments the processor was busy, from which the server counts as full. */
const FULL = 0.95;
const LOOK_EVERY_MS = 250;

const RETRY_AFTER_SEC = 5;

/** `ahead`: a page's data asked for before anybody clicked. */
export const isExtra = (url: string, ahead = false) => ahead || EXTRAS.test(url);

/** Whether one more extra has to go, with this many under way. */
export const noRoom = (extras: number, busy: number) => busy >= FULL && extras >= EXTRAS_AT_ONCE;

let installed = false;

/** Called once, when the server starts (instrumentation.ts). It has to answer before Next.js, whose work is the cost. */
export function shedWhenFull() {
  if (installed || process.env.VERCEL) return;
  installed = true;
  let before: EventLoopUtilization = performance.eventLoopUtilization();
  let busy = 0;
  let extras = 0;
  setInterval(() => {
    const now = performance.eventLoopUtilization();
    busy = performance.eventLoopUtilization(now, before).utilization;
    before = now;
  }, LOOK_EVERY_MS).unref();

  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string, ...args: unknown[]): boolean {
    const [req, res] = args as [IncomingMessage, ServerResponse];
    if (event === "request" && isExtra(req.url ?? "", req.headers["next-router-prefetch"] !== undefined)) {
      if (noRoom(extras, busy)) {
        // An upload nobody reads would hold the connection.
        const close = req.method === "GET" ? {} : { Connection: "close" };
        res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": RETRY_AFTER_SEC, ...close });
        res.end('{"error":"Too many requests — slow down."}');
        return true;
      }
      extras++;
      res.once("close", () => extras--);
    }
    return Reflect.apply(emit, this, [event, ...args]) as boolean;
  } as typeof emit;
}
