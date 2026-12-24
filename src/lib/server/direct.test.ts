import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { answerDirectly, directRoute } from "./direct";
import { sendPacked } from "./packed";
import { setUpstreamTransport } from "../feeds/upstream";

const server = createServer((req, res) => {
  const route = directRoute(req);
  if (route) void answerDirectly(route, req, res);
  else res.writeHead(404).end();
});
let base = "";

beforeAll(async () => {
  sendPacked();
  const features = Array.from({ length: 30 }, (_, i) => ({
    properties: { id: `urn:oid:${i}`, event: "Tornado Warning", description: "Take cover now.", sent: new Date().toISOString(), expires: new Date(Date.now() + 3_600_000).toISOString(), parameters: {} },
    geometry: { type: "Polygon", coordinates: [[[-97, 35], [-96, 35], [-96, 36], [-97, 35]]] },
  }));
  setUpstreamTransport(async (url) => {
    if (url.includes("nexrad_attr")) throw new Error("down");
    return { features };
  });
  await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

it("answers as the route does, compressed, and with 304 when nothing changed", async () => {
  const res = await fetch(`${base}/api/alerts?scope=national`, { headers: { "accept-encoding": "br" } });
  expect([res.status, res.headers.get("content-encoding"), res.headers.get("cache-control"), res.headers.get("content-type")]).toEqual([200, "br", "public, max-age=45, s-maxage=45", "application/json"]);
  expect(((await res.json()) as { alerts: unknown[] }).alerts).toHaveLength(30);
  const again = await fetch(`${base}/api/alerts?scope=national`, { headers: { "if-none-match": res.headers.get("etag")! } });
  expect([again.status, await again.text()]).toEqual([304, ""]);
});

it("passes on what's wrong, and what isn't one of them", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await fetch(`${base}/api/alerts`)).status).toBe(400);
  const down = await fetch(`${base}/api/storm-eta?lat=35&lon=-97`);
  expect([down.status, down.headers.get("cache-control")]).toEqual([502, "no-store"]);
  for (const path of ["/", "/api/alerts/x", "/api/posts", "/constructor"]) expect((await fetch(base + path)).status).toBe(404);
  expect((await fetch(`${base}/api/alerts?scope=national`, { method: "POST" })).status).toBe(404);
});
