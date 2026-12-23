import { ServerResponse } from "node:http";
import { EDGE_HEADER } from "./edge-cache";

/**
 * The headers in next.config.ts go out with whatever a page answers, a "500 Internal Server Error" too, and
 * Cloudflare would keep that one like the page. So the header that lets it goes only with the page itself (200) and
 * "nothing changed" (304). Called once, when the server starts (instrumentation.ts).
 */
export function neverKeepErrors() {
  const writeHead = ServerResponse.prototype.writeHead as (this: ServerResponse, status: number, ...rest: unknown[]) => ServerResponse;
  ServerResponse.prototype.writeHead = function (this: ServerResponse, status: number, ...rest: unknown[]) {
    if (status !== 200 && status !== 304 && !this.headersSent) this.removeHeader(EDGE_HEADER);
    return writeHead.call(this, status, ...rest);
  } as typeof ServerResponse.prototype.writeHead;
}
