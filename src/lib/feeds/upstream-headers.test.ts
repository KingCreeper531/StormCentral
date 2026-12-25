import { afterEach, expect, it, vi } from "vitest";
import { upstreamJson, upstreamText } from "./upstream";

// What goes out to a weather service besides the address.
const sent = (url: string, how: (url: string) => Promise<unknown>) => {
  const ask = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", ask);
  return how(url).then(() => ask.mock.calls[0]![1]!);
};
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["warnings", "https://api.weather.gc.ca/collections/weather-alerts/items?f=json", upstreamJson],
  ["radar times", "https://geo.weather.gc.ca/geomet?request=GetCapabilities", upstreamText],
] as const)("asks Canada for its %s without a no-cache header, as its usage policy wants, and with our name", async (_, url, how) => {
  const init = await sent(url, how);
  // fetch adds "Cache-Control: no-cache" and "Pragma: no-cache" to these three.
  expect(["no-store", "no-cache", "reload"]).not.toContain(init.cache);
  expect(new Headers(init.headers).has("cache-control")).toBe(false);
  // Next.js still keeps nothing of it.
  expect((init as { next?: { revalidate?: number } }).next?.revalidate).toBe(0);
  expect(new Headers(init.headers).get("user-agent")).toContain("StormCentral");
});

it("has everybody else's answers as fresh as before", async () => {
  expect((await sent("https://api.weather.gov/alerts/active", upstreamJson)).cache).toBe("no-store");
});
