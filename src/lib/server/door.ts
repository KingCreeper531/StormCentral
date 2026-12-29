import { Server, type IncomingMessage, type ServerResponse } from "node:http";

/**
 * Next.js takes visitors in before the server is ready, keeps them waiting, and then answers all of them at once, in the
 * order they came: in a rush whoever asked for the warnings waited behind a thousand others, up to seven seconds. So while
 * the server starts, they wait here. When it opens, the warnings go first, and the rest comes one by one (shed.ts).
 *
 * Imports nothing of ours: each millisecond until it's in place lets some by.
 */
interface Waiting {
  server: Server;
  args: unknown[];
}
let waiting: Waiting[] | null = null;
/** Whatever goes wrong while starting, nobody is kept out for longer. */
const AT_MOST_MS = 8_000;

/** Whether this visitor waits: until `open` only. */
export function keep(server: Server, event: string, args: unknown[]): boolean {
  if (!waiting || event !== "request") return false;
  waiting.push({ server, args });
  return true;
}

/** Shuts it. What it gives opens it again, those first that `ahead` names; a second time it does nothing. */
export function shut(ahead: (method: string | undefined, url: string) => boolean = () => false): () => void {
  waiting = [];
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string, ...args: unknown[]): boolean {
    return keep(this, event, args) || (Reflect.apply(emit, this, [event, ...args]) as boolean);
  } as typeof emit;
  const open = () => {
    clearTimeout(timer);
    const all = waiting ?? [];
    waiting = null;
    const first = ({ args }: Waiting) => ahead((args[0] as IncomingMessage).method, (args[0] as IncomingMessage).url ?? "");
    for (const those of [all.filter(first), all.filter((w) => !first(w))])
      for (const { server, args } of those) if (!(args[1] as ServerResponse).destroyed) server.emit("request", ...args);
  };
  const timer = setTimeout(open, AT_MOST_MS);
  timer.unref();
  return open;
}

/**
 * What never stands in line: the country's warnings, a place's own, the hazard map, and whether the server is up. All
 * others come after them (shed.ts).
 */
const AHEAD = /^\/api\/(alerts|hazards|health)(\?|$)/;
export const goesAhead = (method: string | undefined, url: string) => method === "GET" && AHEAD.test(url);
