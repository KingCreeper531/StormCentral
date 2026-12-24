import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { neverKeepErrors } from "./edge-errors";
import { onlyKeepPieces, questionOf, remember, repeat } from "./pages";

let made = 0;
let status = 200;
let type = "text/x-component";
const server = createServer((req, res) => {
  const question = questionOf(req);
  if (question && repeat(question, res)) return;
  if (question) remember(question, res);
  made++;
  const segment = String(req.headers["next-router-segment-prefetch"]);
  for (const name of ["rsc", "next-router-prefetch", "next-router-segment-prefetch"]) delete req.headers[name]; // as Next.js does
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "s-maxage=31536000");
  res.setHeader("Cloudflare-CDN-Cache-Control", "public, max-age=60");
  res.write("one ");
  res.end(Buffer.from(`${req.url} ${segment}`));
});
let base = "";
beforeAll(async () => {
  neverKeepErrors(); // both, as on the server
  onlyKeepPieces();
  await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => void ([made, status, type] = [0, 200, "text/x-component"]));

const ask = async (path: string, headers: Record<string, string> = {}) => {
  const res = await fetch(base + path, { headers: { rsc: "1", "next-router-prefetch": "1", ...headers } });
  return [res.status, res.headers.get("content-type"), await res.text()];
};

it("has Next.js answer for a main screen once, and says the same to everyone after that", async () => {
  const first = await ask("/news?_rsc=abc");
  expect(first).toEqual([200, "text/x-component", "one /news?_rsc=abc undefined"]);
  for (let i = 0; i < 20; i++) expect(await ask("/news?_rsc=abc", { cookie: `sc_session=${i}` })).toEqual(first);
  expect(made).toBe(1);
});

it("keeps apart what Next.js does", async () => {
  await ask("/settings?_rsc=a");
  expect((await ask("/settings?_rsc=a", { "next-router-segment-prefetch": "/_tree" }))[2]).toContain("_tree");
  expect(made).toBe(2);
});

it("leaves alone what may differ between people, and what went wrong", async () => {
  const each = async (path: string, headers = {}) => {
    made = 0;
    await ask(path, headers);
    await ask(path, headers);
    return made;
  };
  expect(await each("/u/somebody?_rsc=a")).toBe(2);
  expect(await each("/news?_rsc=a&x=1")).toBe(2);
  expect(await each("/news?_rsc=b", { "next-router-state-tree": "x" })).toBe(2);
  expect(await each("/news")).toBe(2);
  status = 500;
  expect(await each("/news?_rsc=c")).toBe(2);
});

it("lets Cloudflare keep a piece that was properly asked for, and nothing else under its address", async () => {
  const kept = async (headers: Record<string, string>) => {
    const res = await fetch(`${base}/alerts?_rsc=k`, { headers: { "next-router-prefetch": "1", ...headers } });
    return [res.headers.get("cloudflare-cdn-cache-control"), res.headers.get("cache-control")];
  };
  const never = [null, "private, no-store"];
  type = "text/html; charset=utf-8";
  for (const headers of [{}, { rsc: "0" }, { rsc: "1, x" }, { rsc: "1" }] as Record<string, string>[]) expect(await kept(headers), JSON.stringify(headers)).toEqual(never);
  status = 404;
  expect(await kept({ "next-router-segment-prefetch": "/nope" })).toEqual(never);
  expect(await kept({ rsc: "1" })).toEqual(never);
  [status, type] = [200, "text/x-component"];
  expect(await kept({})).toEqual(never);
  expect((await kept({ rsc: "1" }))[0]).toBe("public, max-age=60");
  // And none of it is what's repeated from memory.
  expect((await ask("/alerts?_rsc=k"))[1]).toBe("text/x-component");
  // What isn't asked for ahead is none of this one's business.
  type = "text/html; charset=utf-8";
  expect((await fetch(`${base}/alerts`)).headers.get("cloudflare-cdn-cache-control")).toBe("public, max-age=60");
});
