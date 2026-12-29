import { environmentManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/http";
import { feedAgain } from "./later-queries";

// On a server nothing is asked again by the clock.
beforeAll(() => environmentManager.setIsServer(() => false));
afterAll(() => environmentManager.setIsServer(() => true));
afterEach(() => void vi.useRealTimers());

it("asks for the reports again and again while the server is full, however often the page is drawn", async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  let asked = 0;
  const options = () => ({
    queryKey: ["posts"],
    queryFn: async () => {
      asked++;
      if (asked < 6) throw new HttpError("full", 503);
      return "reports";
    },
    retry: false,
    // As a component gives it: anew each time it's drawn.
    refetchInterval: (q: Parameters<typeof feedAgain>[0]) => feedAgain(q),
  });
  const observer = new QueryObserver(client, options());
  const stop = observer.subscribe(() => {});
  for (let s = 0; s < 300; s += 5) {
    await vi.advanceTimersByTimeAsync(5_000);
    observer.setOptions(options());
  }
  // Every 20 to 40 seconds, and no more once they're here.
  expect(asked).toBe(6);
  expect(observer.getCurrentResult().data).toBe("reports");
  stop();
  client.clear();
});

it("doesn't ask again for what won't change", () => {
  expect(feedAgain({ state: { error: new HttpError("no", 400) } })).toBe(false);
  expect(feedAgain({ state: { error: null } })).toBe(false);
});
