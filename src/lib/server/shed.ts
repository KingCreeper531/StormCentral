import { Server, type IncomingMessage, type ServerResponse } from "node:http";
import { performance, type EventLoopUtilization } from "node:perf_hooks";
import { questionOf, remember, repeat } from "./pages";

/**
 * What gives way when more people come than this server can answer. Every request takes a turn of one processor, so with
 * too many of them all wait, the warnings behind the rest. Then the extras below are turned away at once ("try again in a
 * few seconds", which the app does), beyond the few there is room for. Everything else is never turned away here:
 * warnings, storm cells, radar, whatever a new route is about, a page somebody goes to, and anything somebody sends us
 * (a storm report, taking a false one down).
 */
const EXTRAS = /^\/api\/(posts|comments|auth\/(me|logout)|account|settings|activity|flags|blocks|moderation|community|chasers|chaser-streams|media|news|gis|webcams|gnss|live-drawing|aviation|address|storm-history|climate|flood-zones)(\/|\?|$)/;

// Signing in has limits and a queue of its own (lib/auth/password.ts).

/** This many extras at a time still get their turn. */
const EXTRAS_AT_ONCE = 24;
/** How much of the last moments the processor was busy, from which the server counts as full. */
const FULL = 0.95;
const LOOK_EVERY_MS = 250;

const RETRY_AFTER_SEC = 5;

/** What next.config.ts sends with every answer, for the ones Next.js doesn't give. (The rest of it is about pages.) */
export const SAFE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Strict-Transport-Security": "max-age=63072000" } as const;

/** `ahead`: a page's data asked for before anybody clicked. */
export const isExtra = (url: string, ahead = false) => ahead || EXTRAS.test(url);

/** Whether one more extra has to go, with this many under way. */
export const noRoom = (extras: number, busy: number) => busy >= FULL && extras >= EXTRAS_AT_ONCE;

type Visitors = Pick<typeof import("./visitors"), "isVisitor" | "answerVisitor">;
type Direct = Pick<typeof import("./direct"), "directRoute" | "answerDirectly">;

let installed = false;

/**
 * Looks at each request before Next.js, whose work is most of what one costs: extras go when there's no room, and what
 * can be answered without it is (visitors.ts, direct.ts). Called once, when the server starts (instrumentation.ts).
 */
export function answerFirst({ isVisitor, answerVisitor }: Visitors, { directRoute, answerDirectly }: Direct) {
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
    const route = event === "request" ? directRoute(req) : undefined;
    if (route) {
      void answerDirectly(route, req, res);
      return true;
    }
    const question = event === "request" ? questionOf(req) : null;
    if (question && repeat(question, res)) return true;
    if (event === "request" && req.method === "GET" && isExtra(req.url ?? "", req.headers["next-router-prefetch"] !== undefined)) {
      if (noRoom(extras, busy)) {
        res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": RETRY_AFTER_SEC, ...SAFE });
        res.end('{"error":"Too many requests — slow down."}');
        return true;
      }
      if (question) remember(question, res);
      extras++;
      res.once("close", () => extras--);
      if (isVisitor(req)) {
        void answerVisitor(req, res).then((done) => done || Reflect.apply(emit, this, [event, ...args]));
        return true;
      }
    }
    return Reflect.apply(emit, this, [event, ...args]) as boolean;
  } as typeof emit;
}
