import { afterEach, expect, it, vi } from "vitest";
import { askedEarly, takeEarly } from "./early";

afterEach(() => vi.unstubAllGlobals());

it("hands an early answer over once, and only a fresh one that asking again wouldn't better", async () => {
  const at = performance.now();
  const early = (answer: Promise<Response>, when = at) => (answer.catch(() => {}), { answer, at: when });
  vi.stubGlobal("window", {
    __early: {
      "/a": early(Promise.resolve(new Response("1"))),
      // The NWS about a place it has no warnings for: asked again it would say the same.
      "/abroad": early(Promise.resolve(new Response("out of bounds", { status: 400 }))),
      "/busy": early(Promise.resolve(new Response("", { status: 503 }))),
      "/lost": early(Promise.reject(new TypeError("Failed to fetch"))),
      "/old": early(Promise.resolve(new Response("1")), at - 60_000),
    },
  });
  expect(await (await takeEarly("/a"))!.text()).toBe("1");
  expect((await takeEarly("/abroad"))!.status).toBe(400);
  for (const url of ["/a", "/abroad", "/busy", "/lost", "/old", "/unknown"]) expect(await takeEarly(url)).toBeNull();
  // One that's only asked for once the page has loaded: whoever needs it before asks for it, and then nobody else does.
  const later: Record<string, null> = { "/later": null };
  vi.stubGlobal("window", { __early: later });
  expect(askedEarly("/later")).toBe(false);
  expect(await takeEarly("/later")).toBeNull();
  expect("/later" in later).toBe(false);
});

it("lets whoever waits for an early answer stop waiting", async () => {
  vi.stubGlobal("window", { __early: { "/slow": { answer: new Promise(() => {}), at: performance.now() } } });
  await expect(takeEarly("/slow", AbortSignal.timeout(5))).rejects.toThrow();
});
