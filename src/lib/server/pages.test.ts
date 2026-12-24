import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { questionOf, remember, repeat } from "./pages";

let made = 0;
let status = 200;
const server = createServer((req, res) => {
  const question = questionOf(req);
  if (question && repeat(question, res)) return;
  if (question) remember(question, res);
  made++;
  res.statusCode = status;
  res.setHeader("Content-Type", "text/x-component");
  res.write("one ");
  res.end(Buffer.from(`${req.url} ${String(req.headers["next-router-segment-prefetch"])}`));
});
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => void ([made, status] = [0, 200]));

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
