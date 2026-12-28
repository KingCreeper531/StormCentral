import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import * as line from "#turns";
import * as browser from "./turns.browser";
import * as server from "./turns";

const asked: { url: string; picked?: boolean }[] = [];
let inside = 0;
vi.mock("#turns", async (original) => {
  const real = await original<typeof server>();
  const inTurn: typeof real.inTurn = (url, run, picked) => {
    asked.push({ url, ...(picked && { picked }) });
    return real.inTurn(url, async () => {
      inside++;
      try {
        return await run();
      } finally {
        inside--;
      }
    }, picked);
  };
  return { ...real, inTurn };
});
const { upstreamJson, upstreamText } = await import("./upstream");

afterEach(() => vi.unstubAllGlobals());

it("is what our server has, and not the browser's", () => {
  expect(line.crowded).toBe(server.crowded);
  expect(line.gotNoTurn).toBe(server.gotNoTurn);
});

it("is passed by every question our server asks, a second try and what somebody picked included", async () => {
  let n = 0;
  const outside: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (!inside) outside.push(url);
    return ++n === 1 ? new Response("no", { status: 503 }) : new Response("{}", { status: 200 });
  });
  await upstreamJson("https://api.weather.gov/a");
  await upstreamJson("https://api.weather.gov/b", { picked: true });
  await upstreamText("https://api.weather.gov/c");
  await upstreamText("https://api.weather.gov/d", { noCors: true, picked: true });
  expect(asked.map((a) => a.url.at(-1) + (a.picked ? " picked" : ""))).toEqual(["a", "a", "b picked", "c", "d picked"]);
  expect(n).toBe(5);
  expect(outside).toEqual([]);
});

it("has nobody wait in a browser", async () => {
  const run = vi.fn(async () => 7);
  expect(await browser.inTurn("https://api.weather.gov/", run)).toBe(7);
  expect(run).toHaveBeenCalledOnce();
  expect(browser.crowded("api.weather.gov")).toEqual({ few: false, waiting: 0 });
  await expect(browser.inTurn("https://api.weather.gov/", () => Promise.reject(new Error("no")))).rejects.toThrow("no");
  expect(browser.gotNoTurn(new Error("no"))).toBe(false);
});

it("is only ever loaded by the name that gives a browser its own", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  // (Next to it, or by its folder. Other folders have a "turns" that is about something else.)
  const names = (f: string) => (path.dirname(f) === path.join("lib", "feeds") ? /["'](\.\/|.*feeds\/)turns(\.browser)?["']/ : /["'].*feeds\/turns(\.browser)?["']/);
  const direct = files.filter((f) => readFileSync(path.join(src, f), "utf8").split("\n").some((row) => names(f).test(row) && !row.startsWith("import type ")));
  expect(direct).toEqual([]);
  const { imports } = JSON.parse(readFileSync(path.join(src, "../package.json"), "utf8")) as { imports: Record<string, unknown> };
  expect(imports["#turns"]).toEqual({ browser: "./src/lib/feeds/turns.browser.ts", default: "./src/lib/feeds/turns.ts" });
});
