import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BBox } from "@/lib/geo";
import { barePage } from "./test-page";
import { usePastInView, type Known, type PastInView } from "./use-past-in-view";

const answers = vi.hoisted(() => [] as ((list: unknown[]) => void)[]);
vi.mock("@/lib/past-tornadoes/load", async (real) => ({ ...(await real<object>()), tornadoesIn: () => new Promise((yes) => answers.push(yes)) }));

const KNOWN: Known = { all: [], warningsFailed: false, warningsLoading: false };
const box = (west: number): BBox => ({ west, east: west + 0.2, south: 35, north: 35.2 });
const tornado = (lon: number) => ({ file: "34_-98", tornado: { i: 1, r: 3, path: [{ lat: 35.1, lon }, { lat: 35.1, lon: lon + 0.1 }] } });

// By the test's clock: the page hears of an answer one turn of it later, however long the machine takes for that.
beforeEach(() => {
  vi.useFakeTimers();
  barePage();
});
afterEach(() => void vi.useRealTimers());

it('says "none" only once the new view\'s own answer is there', async () => {
  let got: PastInView | null = null;
  const View = ({ bbox }: { bbox: BBox }) => ((got = usePastInView(bbox, KNOWN)), null);
  const client = new QueryClient();
  const root = createRoot(document.createElement("div"));
  const show = (bbox: BBox) => act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(View, { bbox }))));
  const answer = (list: unknown[]) =>
    act(async () => {
      answers.shift()!(list);
      await vi.advanceTimersByTimeAsync(5);
    });
  await show(box(-98));
  expect(got).toMatchObject({ why: "loading" });
  await answer([tornado(-97.95)]);
  expect(got).toMatchObject({ why: null, list: [{}] });
  // Far to the side: the last view's list has nothing here, which says nothing.
  await show(box(-90));
  expect(got).toMatchObject({ why: "loading", list: [] });
  await answer([]);
  expect(got).toMatchObject({ why: null, list: [] });
  await act(async () => root.unmount());
});

it("shows nothing while nobody knows whether a warning is in effect", async () => {
  for (const known of [{ ...KNOWN, warningsFailed: true }, { ...KNOWN, warningsLoading: true }]) {
    let got: PastInView | null = null;
    const View = () => ((got = usePastInView(box(-98), known)), null);
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(View))));
    expect(got).toMatchObject({ why: "unsure", list: [] });
    await act(async () => root.unmount());
  }
});

it("is asked about every warning in effect, not only those the map draws: with NWS warnings switched off it would stay under a real one", () => {
  expect(readFileSync("src/components/radar/radar-map.tsx", "utf8")).toMatch(/pastPaths\}.*known: d\.alerts /);
  expect(readFileSync("src/components/radar/past-in-view.tsx", "utf8")).toContain("usePastInView(d.bbox, d.alerts)");
});
