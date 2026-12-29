import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { goesAhead, letAheadIn, shut } from "./door";
import { comesSoon, oneByOne } from "./shed";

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
  const open = shut();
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

it("lets those in who ask for the warnings as soon as they can be answered, and loses nobody when one goes wrong", async () => {
  answered.length = 0;
  const open = shut();
  const page = fetch(`${base}/`).then((r) => r.text());
  const before = fetch(`${base}/api/alerts?lat=1&lon=2`).then((r) => r.text());
  await new Promise((r) => setTimeout(r, 30));
  expect(answered).toEqual([]);
  letAheadIn();
  expect([await before, await fetch(`${base}/api/health`).then((r) => r.text())]).toEqual(["ok", "ok"]);
  expect(answered).toEqual(["/api/alerts?lat=1&lon=2", "/api/health"]);
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  server.prependOnceListener("request", () => {
    throw new Error("broken");
  });
  const second = fetch(`${base}/second`).then((r) => r.text());
  void page.catch(() => {});
  await new Promise((r) => setTimeout(r, 30));
  open();
  expect(await second).toBe("ok");
  expect(said).toHaveBeenCalledOnce();
  said.mockRestore();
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

it("takes storms on their way before pages, and still a page now and then", async () => {
  const done: string[] = [];
  const inLine = oneByOne();
  inLine(() => {});
  for (let i = 0; i < 10; i++) inLine(() => void done.push("page"));
  for (let i = 0; i < 10; i++) inLine(() => void done.push("storm"), true);
  while (done.length < 20) await new Promise((r) => setImmediate(r));
  expect(done.slice(0, 10).join(" ")).toBe("storm storm storm storm page storm storm storm storm page");
  expect(["/api/storm-eta?lat=1", "/api/canada-alerts", "/api/water-alerts?x=1", "/api/world-warnings?lat=1", "/", "/api/posts"].map(comesSoon)).toEqual([true, true, true, true, false, false]);
});
