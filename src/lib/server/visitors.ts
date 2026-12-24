import type { IncomingMessage, ServerResponse } from "node:http";
import { mpingEnabled } from "./mping";
import { SAFE } from "./shed";
import { feedQuery, postsForVisitors } from "./shared-posts";

/**
 * The two questions everybody's app asks on opening that can't be kept by Cloudflare, because the answer depends on who is
 * signed in: who am I, and what have spotters reported here. Nearly everybody on a storm day isn't signed in. For them
 * there is nothing to look up, and nearly all the work was Next.js finding and running the route (1.5 ms of a processor
 * that all requests share), so they're answered before it (shed.ts). The routes stay as they are for everyone else, and
 * answer the same.
 */

/** The route also has reports checked again now and then (api/posts/route.ts): it still gets one request this often. */
const ROUTE_EVERY_MS = 20_000;
let routeAt = -Infinity;

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...SAFE };

/** Answers the request and says so, or leaves it for the route. */
export async function answerVisitor(req: IncomingMessage, res: ServerResponse, now = Date.now()): Promise<boolean> {
  // Compressed by the web server in front, on the other processor.
  const send = (data: unknown) => (res.writeHead(200, JSON_HEADERS), res.end(JSON.stringify(data)), true);
  const [path, query] = (req.url ?? "").split("?", 2);
  if (path === "/api/auth/me") return send({ user: null, mping: mpingEnabled(), presenter: false });
  const q = feedQuery(new URLSearchParams(query));
  if (typeof q === "string") return false;
  if (now - routeAt >= ROUTE_EVERY_MS) {
    routeAt = now;
    return false;
  }
  try {
    return send(await postsForVisitors(q));
  } catch {
    return false; // the route says what's wrong
  }
}

/** Whether a request is one of these: no session, and not the Android app's background check, which gets a shorter list. */
export const isVisitor = (req: IncomingMessage) =>
  req.method === "GET" &&
  /^\/api\/(auth\/me|posts)(\?|$)/.test(req.url ?? "") &&
  !req.headers.cookie?.includes("sc_session=") &&
  !req.headers["user-agent"]?.startsWith("StormCentral/");
