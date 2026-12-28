import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "./test-page";
import { useFailure } from "./use-failure";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("a failed question that is asked again stays failed until there's an answer, and another place's starts anew", async () => {
  vi.useFakeTimers();
  const el = barePage();
  let answer: () => Promise<string> = () => Promise.reject(new Error("no server"));
  const later = (f: () => Promise<string>) => () => new Promise<string>((ok, no) => void setTimeout(() => f().then(ok, no), 1_000));
  const said: string[] = [];
  const Page = ({ place }: { place: string }) => {
    const q = useQuery({ queryKey: [place], queryFn: later(() => answer()), retry: false });
    const now = `${place}: ${useFailure("rain", q)?.message ?? q.data ?? "loading"}`;
    if (now !== said.at(-1)) said.push(now);
    return null;
  };
  const root = createRoot(el);
  const client = new QueryClient();
  const show = (place: string) => act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page, { place }))));
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  let asked = 0;
  const again = async () => {
    asked++;
    await act(async () => void client.refetchQueries());
    expect(client.isFetching()).toBe(1);
    await pass(2_000);
  };
  await show("here");
  await pass(2_000);
  expect(said).toEqual(["here: loading", "here: no server"]);
  await again();
  await again();
  expect([asked, said.length]).toEqual([2, 2]);
  // Put somewhere else on the page it's made anew, and asks again.
  const elsewhere = createRoot(el);
  await act(async () => elsewhere.render(createElement(QueryClientProvider, { client }, createElement(Page, { place: "here" }))));
  expect(client.isFetching()).toBe(1);
  await pass(2_000);
  expect(said).toHaveLength(2);
  await act(async () => elsewhere.unmount());
  answer = () => Promise.resolve("rain");
  await again();
  expect(said.slice(2)).toEqual(["here: rain"]);
  await show("there");
  expect(said.at(-1)).toBe("there: loading");
  await act(async () => root.unmount());
  client.clear();
});
