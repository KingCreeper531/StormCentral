import { ServerResponse } from "node:http";
import { EDGE_HEADER } from "./edge-cache";

/**
 * The headers in next.config.ts go out with whatever a page answers, a "500 Internal Server Error" too, and
 * Cloudflare would keep that one like the page. So the header that lets it goes only with the page itself (200) and
 * "nothing changed" (304). In the same way a file that never changes may be kept for a year, but not the news that it
 * couldn't be read. Called once, when the server starts (instrumentation.ts).
 *
 * The same goes for a piece of the page's data sent to someone who didn't ask for data (`rsc: 1`): Next.js does that
 * for some headers, and kept under the page's address it would be all that everybody gets.
 */
export function neverKeepErrors() {
  const writeHead = ServerResponse.prototype.writeHead as (this: ServerResponse, status: number, ...rest: unknown[]) => ServerResponse;
  ServerResponse.prototype.writeHead = function (this: ServerResponse, status: number, ...rest: unknown[]) {
    if (!this.headersSent) {
      const strayPiece = String(this.getHeader("content-type") ?? "").startsWith("text/x-component") && this.req.headers.rsc !== "1";
      if (strayPiece || (status !== 200 && status !== 304)) this.removeHeader(EDGE_HEADER);
      if (strayPiece) this.setHeader("Cache-Control", "private, no-store");
      else if (status >= 400 && /\bimmutable\b/.test(String(this.getHeader("Cache-Control")))) this.setHeader("Cache-Control", "no-store");
    }
    return writeHead.call(this, status, ...rest);
  } as typeof ServerResponse.prototype.writeHead;
}
