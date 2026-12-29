import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { goesAhead, shut } from "./door";
import { oneByOne } from "./shed";

const answered: string[] = [];
const server = createServer((req, res) => {
  answered.push(req.url!);
  res.end("ok");
});
let base = "";
const emit = Server.prototype.emit;
beforeAll(async () => {
  await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  Server.prototype.emit = emit;
  server.close();
});

it("keeps everybody until it opens, and lets those who ask for the warnings in first", async () => {
  const open = shut(goesAhead);
  const paths = ["/", "/news", "/api/posts", "/api/alerts?scope=national", "/api/hazards?sources=nws&as=packs", "/api/health"];
  const all = [];
  for (const path of paths) {
    all.push(fetch(base + path).then((r) => r.text()));
    await new Promise((r) => setTimeout(r, 20));
  }
  expect(answered).toEqual([]);
  open();
  expect(await Promise.all(all)).toEqual(paths.map(() => "ok"));
  expect(answered.slice(0, 3).sort()).toEqual(["/api/alerts?scope=national", "/api/hazards?sources=nws&as=packs", "/api/health"]);
  expect(answered.slice(3)).toEqual(["/", "/news", "/api/posts"]);
  open();
  expect(await fetch(base).then((r) => r.text())).toBe("ok");
  expect(answered).toHaveLength(7);
});

it("knows what goes ahead", () => {
  for (const url of ["/api/alerts?scope=national", "/api/alerts?lat=1&lon=2", "/api/hazards", "/api/health"]) expect(goesAhead("GET", url), url).toBe(true);
  for (const url of ["/", "/api/posts", "/api/alerts/x", "/api/storm-eta?lat=1", "/api/world-warnings", "/?next=/api/alerts"]) expect(goesAhead("GET", url), url).toBe(false);
  expect(goesAhead("POST", "/api/alerts")).toBe(false);
});

it("takes one at a time, in order, and sees what comes in between", async () => {
  const done: string[] = [];
  const inLine = oneByOne();
  for (let i = 0; i < 2_500; i++) inLine(() => void done.push(`${i}`));
  expect(done).toEqual(["0"]);
  await new Promise((r) => setImmediate(r));
  expect(done.length).toBeLessThan(4);
  done.push("warning");
  while (done.length < 2_501) await new Promise((r) => setImmediate(r));
  expect(done.indexOf("warning")).toBeLessThan(5);
  expect(done.filter((x) => x !== "warning")).toEqual(Array.from({ length: 2_500 }, (_, i) => `${i}`));
  inLine(() => void done.push("last"));
  await new Promise((r) => setTimeout(r, 5));
  expect(done.at(-1)).toBe("last");
});
