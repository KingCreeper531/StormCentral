import { Server, type IncomingMessage, type ServerResponse } from "node:http";
import { performance, type EventLoopUtilization } from "node:perf_hooks";
import { goesAhead, keep, letAheadIn } from "./door";
import { questionOf, remember, repeat } from "./pages";

/**
 * What gives way when more people come than this server can answer. Every request takes a turn of one processor, so with
 * too many of them all wait, the warnings behind the rest. Then the extras below are turned away at once ("try again in a
 * few seconds", which the app does), beyond the few there is room for. Everything else is never turned away here:
 * warnings, storm cells, radar, whatever a new route is about, a page somebody goes to, and anything somebody sends us
 * (a storm report, taking a false one down).
 *
 * Without a place search the app asks Open-Meteo at once, which gets the words typed. The outlines a position is named
 * by (/api/places/names) aren't an extra: without them the app would have to tell BigDataCloud where somebody is.
 */
const EXTRAS = /^\/api\/(posts|comments|auth\/(me|logout)|account|settings|activity|flags|blocks|moderation|community|chasers|chaser-streams|media|news|gis|webcams|gnss|aviation|address|storm-history|climate|flood-zones|living|places(?!\/))(\/|\?|$)/;

// Signing in has limits and a queue of its own (lib/auth/password.ts).

/** This many extras at a time still get their turn. */
const EXTRAS_AT_ONCE = 24;
/**
 * Who somebody is and what a moderator has to look at: refused, someone signed in would seem signed out. So with a
 * session these have room of their own, which visitors don't fill. Not without end: anybody can send such a cookie.
 */
const MEMBERS = /^\/api\/(auth\/me|moderation(\/roles)?)(\?|$)/;
/**
 * What spotters report, read near a warning: refused after all the other extras. They cost a tenth of what a page does, so
 * there's room for more of them, and news or place searches never take it. With the visitors' "who am I" (24) that is still
 * fewer than the connections Caddy has for all of these (96, vps/setup.sh), so whoever is signed in gets through as well.
 * With more, none would ever be refused here: all would wait in Caddy for ten seconds, and with 50,000 people a minute those
 * who waited took 2 GB of memory.
 */
const REPORTS = /^\/api\/posts(\?|$)/;
const REPORTS_AT_ONCE = 48;
/** How much of the last moments the processor was busy, from which the server counts as full. */
const FULL = 0.95;
const LOOK_EVERY_MS = 250;

const RETRY_AFTER_SEC = 5;
/** The page shows one of these, translated, once its own few tries are over (whyFailed in api/http.ts). For the reports it goes on trying (useFeed). */
const FULL_HOUSE = { reports: "Too many people are using Storm Central right now, so this isn't loading yet. It keeps trying by itself. Warnings and radar come first.", extras: "Too many people are using Storm Central right now, so this isn't loading yet. Try again in a moment.", members: "Too many people are using Storm Central right now, so this isn't loading yet. Try again in a moment." };

/** What next.config.ts sends with every answer, for the ones Next.js doesn't give. (The rest of it is about pages.) */
export const SAFE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Strict-Transport-Security": "max-age=63072000" } as const;

/** `ahead`: a page's data asked for before anybody clicked. */
export const isExtra = (url: string, ahead = false) => ahead || EXTRAS.test(url);

export const forMember = (url: string, cookie?: string) => MEMBERS.test(url) && !!cookie?.includes("sc_session=");

/** Whether one more has to go, with this many of its kind under way. */
export const noRoom = (extras: number, busy: number, room = EXTRAS_AT_ONCE) => busy >= FULL && extras >= room;

/** Warnings too, of other lists, and when a storm arrives: before pages and reports. */
const SOON = /^\/api\/(storm-eta|storm-cells|canada-alerts|water-alerts|world-warnings)(\?|$)/;
export const comesSoon = (url: string) => SOON.test(url);
/** So many of those for each of the rest, where both wait: without end nobody would ever see a page. */
const SOON_FIRST = 4;

/**
 * Runs what it's given in order, one each time round: whatever came in meanwhile is seen in between, and a
 * warning (`goesAhead`) never stands behind what came before it. At once when nobody waits. `soon`: before the others.
 */
export function oneByOne(next: (run: () => void) => void = setImmediate) {
  const lines = { soon: line(), rest: line() };
  let taken = false;
  let ahead = 0;
  const turn = () => {
    const which = lines.soon.length() && (ahead < SOON_FIRST || !lines.rest.length()) ? "soon" : "rest";
    ahead = which === "soon" ? ahead + 1 : 0;
    const run = lines[which].take();
    if (!run) return void (taken = false);
    next(turn);
    run();
  };
  return (run: () => void, soon = false) => {
    if (taken) return lines[soon ? "soon" : "rest"].add(run);
    taken = true;
    next(turn);
    run();
  };
}

/** Taking the first of an array moves all the others, thousands of them. */
function line() {
  let all: ((() => void) | undefined)[] = [];
  let at = 0;
  return {
    length: () => all.length - at,
    add: (run: () => void) => void all.push(run),
    take() {
      const run = all[at];
      if (!run) return undefined;
      all[at++] = undefined;
      if (at > 1_000 || at === all.length) [all, at] = [all.slice(at), 0];
      return run;
    },
  };
}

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
  const underWay = { extras: 0, members: 0, reports: 0 };
  setInterval(() => {
    const now = performance.eventLoopUtilization();
    busy = performance.eventLoopUtilization(now, before).utilization;
    before = now;
  }, LOOK_EVERY_MS).unref();

  const inLine = oneByOne();
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string, ...args: unknown[]): boolean {
    if (keep(this, event, args)) return true;
    const [req, res] = args as [IncomingMessage, ServerResponse];
    const route = event === "request" ? directRoute(req) : undefined;
    const ahead = event !== "request" || goesAhead(req.method, req.url ?? "");
    // Whoever has gone by their turn isn't answered any more.
    const later = (run: () => void) => (ahead ? run() : inLine(() => void (res.destroyed || req.socket.destroyed || run()), comesSoon(req.url ?? "")));
    if (route) {
      later(() => void answerDirectly(route, req, res));
      return true;
    }
    const question = event === "request" ? questionOf(req) : null;
    if (question && repeat(question, res)) return true;
    if (event === "request" && req.method === "GET" && isExtra(req.url ?? "", req.headers["next-router-prefetch"] !== undefined)) {
      const url = req.url ?? "";
      const kind = forMember(url, req.headers.cookie) ? "members" : REPORTS.test(url) ? "reports" : "extras";
      if (noRoom(underWay[kind], busy, kind === "reports" ? REPORTS_AT_ONCE : EXTRAS_AT_ONCE)) {
        res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": RETRY_AFTER_SEC, ...SAFE });
        res.end(JSON.stringify({ error: FULL_HOUSE[kind] }));
        return true;
      }
      if (question) remember(question, res);
      underWay[kind]++;
      res.once("close", () => underWay[kind]--);
      if (isVisitor(req)) {
        later(() => void answerVisitor(req, res).then((done) => done || Reflect.apply(emit, this, [event, ...args])));
        return true;
      }
    }
    if (ahead) return Reflect.apply(emit, this, [event, ...args]) as boolean;
    later(() => void Reflect.apply(emit, this, [event, ...args]));
    return true;
  } as typeof emit;
  letAheadIn();
}
