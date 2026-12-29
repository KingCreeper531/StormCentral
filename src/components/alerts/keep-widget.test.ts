import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { barePage } from "@/hooks/test-page";
import type { WidgetSnapshot } from "@/lib/alerting/widget";
import { CURRENT_PLACE_ID, type WatchConfig } from "@/lib/alerting/types";
import { useAppStore } from "@/store/app-store";
import { KeepWidget } from "./keep-widget";

const sent = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock("@/lib/native/sync-runner", () => ({ syncRunner: async (_: unknown, widget: WidgetSnapshot | null) => void sent.push(widget?.place.name) }));
vi.mock("@/lib/native/runner-bridge", () => ({ writeShared: async () => {} }));
vi.mock("@/lib/stored-forecast", () => ({ storedForecast: () => ({}) }));

it("the widget keeps one's own town while another is on the screen, also when an airport there has just answered", async () => {
  const page = barePage();
  const client = new QueryClient();
  const norman = { name: "Norman, OK", lat: 35.22, lon: -97.44, source: "search" as const };
  const tulsa = { name: "Tulsa, OK", lat: 36.15, lon: -95.99, source: "search" as const };
  useAppStore.getInitialState().location = tulsa;
  useAppStore.setState({ location: tulsa });
  const cfg = { settings: { enabled: true, watchCurrent: true }, places: [{ id: CURRENT_PLACE_ID, ...norman }], rules: [], units: {} } as unknown as WatchConfig;
  const forecast = { current: { time: 0, temp: 5, code: 0 }, hourly: { time: [], temp: [], code: [] }, daily: { time: [], code: [], tMax: [], tMin: [] }, utcOffsetSeconds: 0 };
  const root = createRoot(page);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(KeepWidget, { cfg }))));
  client.setQueryData(qk.forecast(norman), forecast);
  expect(sent).toEqual(["Norman, OK"]);
  client.setQueryData(qk.forecast(tulsa), forecast);
  client.setQueryData(["aviation", "word", tulsa.lat, tulsa.lon], { onto: (f: object) => f, until: 0 });
  expect(sent).toEqual(["Norman, OK", "Norman, OK", "Norman, OK"]);
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
