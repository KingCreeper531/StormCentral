import type { IncomingMessage, ServerResponse } from "node:http";
import { GET as alerts } from "@/app/api/alerts/route";
import { GET as hazards } from "@/app/api/hazards/route";
import { GET as stormCells } from "@/app/api/storm-cells/route";
import { GET as stormEta } from "@/app/api/storm-eta/route";
import { GET as worldWarnings } from "@/app/api/world-warnings/route";
import { SAFE } from "./shed";

/**
 * The warnings and the storms on their way: what people come for on the day everybody comes. Their routes are the same for
 * everyone and use nothing of Next.js, whose finding and running a route costs several times what the answer does, so on
 * our own server they're called directly (shed.ts).
 */
const ROUTES: ReadonlyMap<string, (req: Request) => Promise<Response>> = new Map([
  ["/api/alerts", alerts],
  ["/api/hazards", hazards],
  ["/api/storm-cells", stormCells],
  ["/api/storm-eta", stormEta],
  // Two thirds of what an answer about a place abroad cost was Next.js.
  ["/api/world-warnings", worldWarnings],
]);

export const directRoute = (req: IncomingMessage) => (req.method === "GET" ? ROUTES.get((req.url ?? "").split("?", 1)[0]!) : undefined);

/** The headers these routes read. */
const PASSED_ON = ["accept-encoding", "if-none-match"] as const;

export async function answerDirectly(route: (req: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Whoever has gone since isn't worked for (world/answer.ts).
  const gone = new AbortController();
  res.once("close", () => res.writableEnded || gone.abort());
  try {
    const headers = new Headers({ "Accept-Encoding": "" });
    for (const name of PASSED_ON) if (req.headers[name]) headers.set(name, String(req.headers[name]));
    const answer = await route(new Request(`http://localhost${req.url}`, { headers, signal: gone.signal }));
    const body = Buffer.from(await answer.arrayBuffer());
    res.statusCode = answer.status;
    answer.headers.forEach((value, name) => void res.setHeader(name, value)); // one at a time: see packed.ts
    for (const [name, value] of Object.entries(SAFE)) res.setHeader(name, value);
    if (answer.status !== 304) res.setHeader("Content-Length", body.length);
    res.end(body);
  } catch (err) {
    console.error("[api]", err instanceof Error ? err.message : err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store", ...SAFE });
    res.end('{"error":"Internal server error"}');
  }
}
