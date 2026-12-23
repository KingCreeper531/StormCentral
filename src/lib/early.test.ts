import { afterEach, expect, it, vi } from "vitest";
import { takeEarly } from "./early";

afterEach(() => vi.unstubAllGlobals());

it("hands an early answer over once, and only a good and fresh one", async () => {
  const at = performance.now();
  const early = (answer: Promise<Response>, when = at) => (answer.catch(() => {}), { answer, at: when });
  vi.stubGlobal("window", {
    __early: {
      "/a": early(Promise.resolve(new Response("1"))),
      "/busy": early(Promise.resolve(new Response("", { status: 503 }))),
      "/lost": early(Promise.reject(new TypeError("Failed to fetch"))),
      "/old": early(Promise.resolve(new Response("1")), at - 60_000),
      "/slow": early(new Promise(() => {})),
    },
  });
  expect(await (await takeEarly("/a"))!.text()).toBe("1");
  for (const url of ["/a", "/busy", "/lost", "/old", "/unknown"]) expect(await takeEarly(url)).toBeNull();
  // Whoever waits for it can stop waiting.
  await expect(takeEarly("/slow", AbortSignal.timeout(5))).rejects.toThrow();
});
