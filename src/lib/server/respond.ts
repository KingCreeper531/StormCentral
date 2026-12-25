import "server-only";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { HttpError } from "../api/http";
import { browserMayShowOld, edgeHeaders } from "./edge-cache";
import { mayPack, PACKED_HEADER } from "./packed";

/** `old`: a browser may show its copy for two more lifetimes while it asks again (`browserMayShowOld`). */
const cacheControl = (maxAgeSec: number, old = false) => `public, max-age=${Math.min(maxAgeSec, 60)}, s-maxage=${maxAgeSec}${old ? `, stale-while-revalidate=${maxAgeSec * 2}` : ""}`;

/** Uniform JSON response with CDN-friendly caching. */
export function jsonResponse(data: unknown, maxAgeSec: number, init: ResponseInit = {}) {
  return Response.json(data, {
    ...init,
    headers: { "Cache-Control": cacheControl(maxAgeSec), ...init.headers },
  });
}

/** The JSON and ETag of an answer already sent. Feeds hand out the same object until their data changes (feeds/cache.ts). */
const written = new WeakMap<object, Written>();

type Packing = "br" | "gzip";
interface Written {
  body: string;
  etag: string;
  /** The same, compressed: once for everybody, when the first browser that takes it asks. */
  packed: Partial<Record<Packing, Promise<Uint8Array<ArrayBuffer>>>>;
}

/** Smaller answers aren't worth compressing. */
const PACK_FROM = 1_024;
const PACK: Record<Packing, (body: string | Uint8Array) => Promise<Uint8Array>> = {
  // Level 5: about gzip's time for a sixth less to send. (The default, 11, takes seconds for the hazard map.)
  br: (body) => promisify(brotliCompress)(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } }),
  gzip: (body) => promisify(gzip)(body),
};

/** The best way of compressing that the browser (or Cloudflare) takes, if any. */
function packingFor(req: Request): Packing | null {
  const takes = new Map(
    (req.headers.get("accept-encoding") ?? "").split(",").map((part) => {
      const [name = "", ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)?.[1]).find((v) => v !== undefined);
      return [name.trim(), q === undefined ? 1 : Number(q)] as const;
    }),
  );
  return (["br", "gzip"] as const).find((p) => (takes.get(p) ?? 0) > 0) ?? null;
}

function write(data: unknown) {
  const known = typeof data === "object" && data !== null ? written.get(data) : undefined;
  if (known) return known;
  const body = JSON.stringify(data);
  const out: Written = { packed: {}, body, etag: `"${createHash("sha1").update(body).digest("base64url")}"` };
  if (typeof data === "object" && data !== null) written.set(data, out);
  return out;
}

/**
 * A feed's JSON with CDN caching and an ETag: when a poll finds the data
 * unchanged, the browser gets an empty 304 instead of the whole payload
 * again (the hazard map alone is hundreds of kilobytes every 2 minutes).
 * A few feeds may be shown past their lifetime while the new answer loads (edge-cache.ts).
 */
export function cachedJsonResponse(req: Request, data: unknown, maxAgeSec: number) {
  const { body, etag } = write(data);
  const path = new URL(req.url).pathname;
  const headers = { "Cache-Control": cacheControl(maxAgeSec, browserMayShowOld(path, maxAgeSec)), ...edgeHeaders(path, maxAgeSec), ETag: etag };
  const match = req.headers.get("if-none-match");
  if (match && match.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}

/**
 * cachedJsonResponse, compressed here. Left to Next.js, the same hazard map (3 MB on a busy day) was compressed anew for
 * everyone who asked, and a hundred at once kept a whole server from answering anybody.
 */
export async function packedJsonResponse(req: Request, data: unknown, maxAgeSec: number): Promise<Response> {
  const res = cachedJsonResponse(req, data, maxAgeSec);
  const out = write(data);
  if (out.body.length < PACK_FROM || !mayPack()) return res;
  res.headers.set("Vary", "Accept-Encoding");
  const packing = res.status === 200 ? packingFor(req) : null;
  if (!packing) return res;
  const packed = await (out.packed[packing] ??= PACK[packing](out.body).then((b) => new Uint8Array(b)));
  res.headers.set(PACKED_HEADER, packing);
  return new Response(packed, { headers: res.headers });
}

/** Bytes that never change under their address: a browser and Cloudflare may keep them for a day. Compressed once, like the feeds. */
const packedBytes = new WeakMap<Uint8Array, Written["packed"]>();
export async function bytesForGood(req: Request, bytes: Uint8Array<ArrayBuffer>): Promise<Response> {
  const headers = { "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=86400, immutable", Vary: "Accept-Encoding" };
  const packing = mayPack() ? packingFor(req) : null;
  if (!packing) return new Response(bytes, { headers });
  let packed = packedBytes.get(bytes);
  if (!packed) packedBytes.set(bytes, (packed = {}));
  const body = await (packed[packing] ??= PACK[packing](bytes).then((b) => new Uint8Array(b)));
  return new Response(body, { headers: { ...headers, [PACKED_HEADER]: packing } });
}

export function errorResponse(err: unknown, fallbackStatus = 502) {
  const status = err instanceof HttpError && err.status >= 400 && err.status < 500 ? err.status : fallbackStatus;
  const message = err instanceof Error ? err.message : "Upstream request failed";
  if (status >= 500) console.error("[api]", message);
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export function badRequest(message: string) {
  return Response.json({ error: message }, { status: 400, headers: { "Cache-Control": "no-store" } });
}
