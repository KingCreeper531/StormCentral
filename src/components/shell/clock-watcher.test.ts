import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { askAfterSleep } from "./clock-watcher";

afterEach(() => vi.unstubAllGlobals());

/** A page with these on the screen, loaded before the device slept; `asked` is what it asks for from then on. */
async function page(visibilityState: string) {
  vi.stubGlobal("document", { visibilityState });
  const client = new QueryClient();
  const asked: string[] = [];
  let answers = true;
  const stops = [["alerts", "local"], ["alerts", "national"], ["forecast"]].map((queryKey) => {
    const queryFn = () => (asked.push(queryKey.join()), answers ? Promise.resolve(1) : new Promise<number>(() => {}));
    return new QueryObserver(client, { queryKey, queryFn, refetchOnWindowFocus: true }).subscribe(() => {});
  });
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));
  asked.length = 0;
  return { client, asked, silent: () => void (answers = false), stop: () => stops.forEach((stop) => stop()) };
}

it("asks for the warnings first after sleep, then for the rest", async () => {
  const { client, asked, stop } = await page("visible");
  askAfterSleep(client);
  await vi.waitFor(() => expect(asked).toEqual(["alerts,local", "alerts,national", "forecast"]));
  stop();
});

it("asks for the warnings anew when a question from before is still open, once", async () => {
  const { client, asked, silent, stop } = await page("visible");
  silent();
  void client.refetchQueries();
  await vi.waitFor(() => expect(asked).toHaveLength(3));
  askAfterSleep(client);
  await vi.waitFor(() => expect(asked.slice(3)).toEqual(["alerts,local", "alerts,national"]));
  stop();
});

it("leaves a page that nobody looks at alone: it asks when it's looked at", async () => {
  const { client, asked, stop } = await page("hidden");
  askAfterSleep(client);
  await new Promise((r) => setTimeout(r, 20));
  expect(asked).toEqual([]);
  stop();
});
