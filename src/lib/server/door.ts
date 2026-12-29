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
/** Whether those who go ahead are let in already. */
let aheadIn = false;
/** Whatever goes wrong while starting, nobody is kept out for longer. */
const AT_MOST_MS = 8_000;

/** Whether this visitor waits: until `open` only. */
export function keep(server: Server, event: string, args: unknown[]): boolean {
  if (!waiting || event !== "request") return false;
  const { method, url = "" } = args[0] as IncomingMessage;
  if (aheadIn && goesAhead(method, url)) return false;
  waiting.push({ server, args });
  return true;
}

/** Lets a visitor in who has waited. Whatever goes wrong with one, the others behind come in too. */
function letIn({ server, args }: Waiting) {
  try {
    if (!(args[1] as ServerResponse).destroyed) server.emit("request", ...args);
  } catch (err) {
    console.error("[start]", err instanceof Error ? err.message : err);
  }
}
const isAhead = ({ args }: Waiting) => goesAhead((args[0] as IncomingMessage).method, (args[0] as IncomingMessage).url ?? "");

/** Those who ask for warnings needn't wait once somebody is there to answer them (shed.ts): a place's own have nothing to do with the country's. */
export function letAheadIn() {
  aheadIn = true;
  const first = (waiting ?? []).filter(isAhead);
  if (waiting) waiting = waiting.filter((w) => !isAhead(w));
  first.forEach(letIn);
}

/** Shuts it. What it gives opens it again, for those first who go ahead; a second time it does nothing. */
export function shut(): () => void {
  waiting = [];
  aheadIn = false;
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string, ...args: unknown[]): boolean {
    return keep(this, event, args) || (Reflect.apply(emit, this, [event, ...args]) as boolean);
  } as typeof emit;
  const open = () => {
    clearTimeout(timer);
    const all = waiting ?? [];
    waiting = null;
    for (const w of [...all.filter(isAhead), ...all.filter((x) => !isAhead(x))]) letIn(w);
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
