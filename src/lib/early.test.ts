import { afterEach, expect, it, vi } from "vitest";
import { getJson } from "./api/http";
import { askedEarly, takeEarly } from "./early";

afterEach(() => vi.unstubAllGlobals());

it("hands an early answer over once, and only a fresh one that asking again wouldn't better", async () => {
  const at = performance.now();
  const early = (answer: Promise<Response>, when = at, clock = Date.now()) => (answer.catch(() => {}), { answer, at: when, clock, stop: () => {} });
  vi.stubGlobal("window", {
    __early: {
      "/a": early(Promise.resolve(new Response("1"))),
      // The NWS about a place it has no warnings for: asked again it would say the same.
      "/abroad": early(Promise.resolve(new Response("out of bounds", { status: 400 }))),
      "/busy": early(Promise.resolve(new Response("", { status: 503 }))),
      "/lost": early(Promise.reject(new TypeError("Failed to fetch"))),
      "/old": early(Promise.resolve(new Response("1")), at - 60_000),
      // Asked a moment ago by a clock that stands still while the phone sleeps.
      "/slept": early(Promise.resolve(new Response("1")), at, Date.now() - 15 * 60_000),
    },
  });
  expect(await (await takeEarly("/a"))!.text()).toBe("1");
  expect((await takeEarly("/abroad"))!.status).toBe(400);
  for (const url of ["/a", "/abroad", "/busy", "/lost", "/old", "/slept", "/unknown"]) expect(await takeEarly(url)).toBeNull();
  // One that's only asked for once the page has loaded: whoever needs it before asks for it, and then nobody else does.
  const later: Record<string, null> = { "/later": null };
  vi.stubGlobal("window", { __early: later });
  expect(askedEarly("/later")).toBe(false);
  expect(await takeEarly("/later")).toBeNull();
  expect("/later" in later).toBe(false);
});

it("lets whoever waits for an early answer stop waiting", async () => {
  const c = new AbortController();
  const answer = new Promise<Response>((_, no) => c.signal.addEventListener("abort", () => no(c.signal.reason)));
  vi.stubGlobal("window", { __early: { "/slow": { answer, at: performance.now(), clock: Date.now(), stop: (why: unknown) => c.abort(why) } } });
  await expect(takeEarly("/slow", AbortSignal.timeout(5))).rejects.toThrow(/timeout/i);
});

it("gives up on an early answer that stops half way, and the next question is a new one", async () => {
  const c = new AbortController();
  const half = new ReadableStream({
    start(body) {
      body.enqueue(new TextEncoder().encode('{"alerts":['));
      c.signal.addEventListener("abort", () => body.error(c.signal.reason));
    },
  });
  vi.stubGlobal("window", { __early: { "/api/storm-cells": { answer: Promise.resolve(new Response(half)), at: performance.now(), clock: Date.now(), stop: (why: unknown) => c.abort(why) } } });
  const asked = vi.fn(async () => Response.json({ cells: 1 }));
  vi.stubGlobal("fetch", asked);
  await expect(getJson("/api/storm-cells", { timeoutMs: 20 })).rejects.toMatchObject({ name: "TimeoutError" });
  expect(asked).not.toHaveBeenCalled();
  await expect(getJson("/api/storm-cells")).resolves.toEqual({ cells: 1 });
});
