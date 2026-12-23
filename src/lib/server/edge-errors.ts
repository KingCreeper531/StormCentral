import { ServerResponse } from "node:http";
import { EDGE_HEADER } from "./edge-cache";

/**
 * The headers in next.config.ts go out with whatever a page answers, a "500 Internal Server Error" too, and
 * Cloudflare would keep that one like the page. So the header that lets it goes only with the page itself (200) and
 * "nothing changed" (304). In the same way a file that never changes may be kept for a year, but not the news that it
 * couldn't be read. Called once, when the server starts (instrumentation.ts).
 */
export function neverKeepErrors() {
  const writeHead = ServerResponse.prototype.writeHead as (this: ServerResponse, status: number, ...rest: unknown[]) => ServerResponse;
  ServerResponse.prototype.writeHead = function (this: ServerResponse, status: number, ...rest: unknown[]) {
    if (status !== 200 && status !== 304 && !this.headersSent) this.removeHeader(EDGE_HEADER);
    if (status >= 400 && !this.headersSent && /\bimmutable\b/.test(String(this.getHeader("Cache-Control")))) this.setHeader("Cache-Control", "no-store");
    return writeHead.call(this, status, ...rest);
  } as typeof ServerResponse.prototype.writeHead;
}
