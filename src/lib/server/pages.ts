import type { IncomingMessage, ServerResponse } from "node:http";
import { LruCache } from "../lru";

/**
 * The main screens' data, which every open app asks for once so that switching to them is instant (components/ui/link.tsx).
 * These pages are made when the app is built and are the same for everyone until the next version starts, so Next.js
 * answers each such question once and it's repeated from memory after that.
 */
const PAGE = /^\/(news|settings|community|alerts|history)?\?_rsc=[\w-]{1,64}(&dpl=[\w-]{1,64})?$/;
/** What an answer depends on, by Next.js's own `Vary`. */
const VARIES = ["rsc", "next-router-prefetch", "next-router-segment-prefetch"] as const;
const MAX_BYTES = 300_000;

interface Answer {
  headers: [string, number | string | string[]][];
  body: Buffer;
}
const answers = new LruCache<Answer>({ maxEntries: 200, maxBytes: 8_000_000, sizeOf: (a) => a.body.length });

/** The question's name in the memory, or null when it isn't one of these. A page somebody really goes to isn't. */
export function questionOf(req: Pick<IncomingMessage, "method" | "url" | "headers">): string | null {
  if (req.method !== "GET" || !PAGE.test(req.url ?? "") || !req.headers["next-router-prefetch"] || req.headers["next-router-state-tree"]) return null;
  return JSON.stringify([req.url, ...VARIES.map((h) => req.headers[h] ?? ""), /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))]);
}

/** Repeats the answer if there is one. */
export function repeat(question: string, res: ServerResponse): boolean {
  const known = answers.get(question);
  if (!known) return false;
  for (const [name, value] of known.headers) res.setHeader(name, value);
  res.setHeader("Content-Length", known.body.length);
  res.end(known.body);
  return true;
}

/** Keeps what Next.js answers, as it goes out. */
export function remember(question: string, res: ServerResponse): void {
  const parts: Buffer[] = [];
  let size = 0;
  const take = (chunk: unknown, encoding: unknown) => {
    if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) return;
    const part = typeof chunk === "string" ? Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8") : Buffer.from(chunk);
    size += part.length;
    if (size <= MAX_BYTES) parts.push(part);
  };
  const { write, end } = res;
  res.write = function (this: ServerResponse, ...args: unknown[]) {
    take(args[0], args[1]);
    return Reflect.apply(write, this, args) as boolean;
  } as typeof write;
  res.end = function (this: ServerResponse, ...args: unknown[]) {
    take(args[0], args[1]);
    return Reflect.apply(end, this, args) as ServerResponse;
  } as typeof end;
  res.once("finish", () => {
    if (res.statusCode !== 200 || size > MAX_BYTES || !size || res.hasHeader("set-cookie")) return;
    const headers = Object.entries(res.getHeaders()).filter(([name, v]) => v !== undefined && !/^(date|connection|keep-alive|transfer-encoding|content-length)$/.test(name)) as Answer["headers"];
    answers.set(question, { headers, body: Buffer.concat(parts) });
  });
}
