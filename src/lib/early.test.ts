import { afterEach, expect, it, vi } from "vitest";
import { takeEarly } from "./early";

afterEach(() => vi.unstubAllGlobals());

it("hands an early answer over once, and only a good and fresh one", async () => {
  const at = performance.now();
  const early = (answer: Promise<Response>, when = at) => (answer.catch(() => {}), { answer, at: when });
  vi.stubGlobal("window", {
    __early: {
      "/a": early(Promise.resolve(new Response("1"))),
      "/abroad": early(Promise.resolve(new Response("", { status: 400 }))),
      "/busy": early(Promise.resolve(new Response("", { status: 503 }))),
      "/lost": early(Promise.reject(new TypeError("Failed to fetch"))),
      "/old": early(Promise.resolve(new Response("1")), at - 60_000),
    },
  });
  expect(await (await takeEarly("/a"))!.text()).toBe("1");
  expect((await takeEarly("/abroad"))!.status).toBe(400);
  for (const url of ["/a", "/busy", "/lost", "/old", "/unknown"]) expect(await takeEarly(url)).toBeNull();
});

it("lets whoever waits for an early answer stop waiting", async () => {
  vi.stubGlobal("window", { __early: { "/slow": { answer: new Promise(() => {}), at: performance.now() } } });
  await expect(takeEarly("/slow", AbortSignal.timeout(5))).rejects.toThrow();
});
