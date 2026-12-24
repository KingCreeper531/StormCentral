import { createServer, get, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
// @ts-expect-error Next.js brings it along without types.
import compression from "next/dist/compiled/compression";
import { NodeNextRequest, NodeNextResponse } from "next/dist/server/base-http/node";
import { sendResponse } from "next/dist/server/send-response";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sendPacked } from "./packed";
import { packedJsonResponse } from "./respond";

/** An answer the way it goes out: through Next.js's own compression and its own sending of a route's Response. */
const big = { alerts: Array.from({ length: 500 }, (_, id) => ({ id, event: "Tornado Warning" })) };
const zip = compression();
const server = createServer((req, res) => {
  zip(req as never, res as never, async () => {
    const asked = new Request(`http://x${req.url}`, { headers: { "accept-encoding": String(req.headers["accept-encoding"] ?? "") } });
    await sendResponse(new NodeNextRequest(req), new NodeNextResponse(res), await packedJsonResponse(asked, big, 60));
  });
});
const ask = (encodings?: string) =>
  new Promise<{ headers: IncomingMessage["headers"]; body: Buffer }>((resolve, reject) => {
    get({ port: (server.address() as AddressInfo).port, path: "/api/x", headers: encodings ? { "accept-encoding": encodings } : {} }, async (res) => {
      const parts: Buffer[] = [];
      for await (const part of res) parts.push(part as Buffer);
      resolve({ headers: res.headers, body: Buffer.concat(parts) });
    }).on("error", reject);
  });

beforeAll(() => new Promise<void>((r) => void server.listen(0, "127.0.0.1", r)));
afterAll(() => void server.close());

it("reaches the browser compressed once, and saying so", async () => {
  // Before the server is set up for it, Next.js does the compressing.
  const before = await ask("gzip, br");
  expect(before.headers["content-encoding"]).toBe("gzip");
  expect(JSON.parse(gunzipSync(before.body).toString())).toEqual(big);

  sendPacked();
  const br = await ask("gzip, br");
  expect([br.headers["content-encoding"], br.headers["x-packed"]]).toEqual(["br", undefined]);
  expect(JSON.parse(brotliDecompressSync(br.body).toString())).toEqual(big);
  const gz = await ask("gzip");
  expect(gz.headers["content-encoding"]).toBe("gzip");
  expect(JSON.parse(gunzipSync(gz.body).toString())).toEqual(big);
  const plain = await ask();
  expect(plain.headers["content-encoding"]).toBeUndefined();
  expect(JSON.parse(plain.body.toString())).toEqual(big);
});
