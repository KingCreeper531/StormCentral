import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { hazardsFeed } from "../feeds/hazards";
import { decodePack, packsUrl, packUrl, type HazardPacks } from "../hazard-packs";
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
  expect([res.status, res.headers.get("content-encoding"), res.headers.get("cache-control"), res.headers.get("content-type")]).toEqual([200, "br", "public, max-age=20, s-maxage=20", "application/json"]);
  expect(((await res.json()) as { alerts: unknown[] }).alerts).toHaveLength(30);
  const again = await fetch(`${base}/api/alerts?scope=national`, { headers: { "if-none-match": res.headers.get("etag")! } });
  expect([again.status, await again.text()]).toEqual([304, ""]);
});

it("gives a browser the hazard map in packs, which never change under their address", async () => {
  const day = new Date(Date.now() + 86_400_000).toISOString();
  const box = { geometry: { type: "Polygon", coordinates: [[[-97.52, 35.4], [-96, 35.4], [-96, 36], [-97.52, 35.4]]] } };
  const load = vi.spyOn(hazardsFeed, "load").mockResolvedValue({ alerts: Array.from({ length: 40 }, (_, i) => ({ id: `a${i}`, rank: i, ends: day, ...box }) as unknown as WeatherAlert), updated: day, failed: [] });
  const list = await fetch(base + packsUrl("nws"));
  expect([list.status, list.headers.get("cache-control")]).toEqual([200, "public, max-age=15, s-maxage=15"]);
  const { packs } = (await list.json()) as HazardPacks;
  expect(packs).toHaveLength(1);
  for (const packing of ["br", "gzip"]) {
    const pack = await fetch(base + packUrl(packs[0]!.id), { headers: { "accept-encoding": packing } });
    expect([pack.status, pack.headers.get("content-encoding"), pack.headers.get("cache-control")]).toEqual([200, packing, "public, max-age=86400, immutable"]);
    expect(decodePack(new Uint8Array(await pack.arrayBuffer())).map((a) => a.geometry)).toEqual(Array(40).fill(box.geometry));
  }
  const none = await fetch(base + packUrl("unknown"));
  expect([none.status, none.headers.get("cache-control")]).toEqual([404, "no-store"]);
  expect((await fetch(`${base}/api/hazards?sources=nws,x&as=packs`)).status).toBe(400);
  load.mockRestore();
});

it("passes on what's wrong, and what isn't one of them", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await fetch(`${base}/api/alerts`)).status).toBe(400);
  const down = await fetch(`${base}/api/storm-eta?lat=35&lon=-97`);
  expect([down.status, down.headers.get("cache-control")]).toEqual([502, "no-store"]);
  for (const path of ["/", "/api/alerts/x", "/api/posts", "/constructor"]) expect((await fetch(base + path)).status).toBe(404);
  expect((await fetch(`${base}/api/alerts?scope=national`, { method: "POST" })).status).toBe(404);
});
