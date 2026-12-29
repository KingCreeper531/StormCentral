import { environmentManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { useAppStore } from "@/store/app-store";
import { putLocal, qk, useKnownAlerts, useLocalAlerts } from "./queries";
import { barePage } from "./test-page";

// The page's own questions never end here.
vi.mock("@/lib/api/http", async (real) => ({ ...(await real<typeof import("@/lib/api/http")>()), getJson: () => new Promise(() => {}) }));

const HERE = { lat: 35.24, lon: -97.44, name: "Here", source: "gps" as const };
const LEFT = { lat: 35.22, lon: -97.44 };
/** A few steps away. */
const STEP = { lat: 35.241, lon: -97.44 };
const FAR = { lat: 41.5, lon: -90.5 };
const START = Date.UTC(2026, 4, 1, 22);
const at = (min: number) => new Date(START + min * 60_000).toISOString();
const TORNADO = { id: "tor", event: "Tornado Warning", source: "nws", tags: [], sent: at(-1), ends: at(40), expires: at(40), geometry: { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36], [-98, 35]]] } } as unknown as WeatherAlert;
const list = (min: number, ...alerts: WeatherAlert[]): AlertsResponse => ({ alerts, updated: at(min), listChanged: at(min) });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  environmentManager.setIsServer(() => true);
  useAppStore.setState(useAppStore.getInitialState());
});

/** What a page shows of the open place, each time it's drawn. */
async function drawn(own: AlertsResponse, then: (client: QueryClient) => void) {
  vi.useFakeTimers({ now: START, toFake: ["Date"] });
  const box = barePage();
  environmentManager.setIsServer(() => false);
  useAppStore.setState({ location: HERE, hydrated: true });
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(HERE), own);
  const shown: string[][] = [];
  const Page = () => {
    shown.push(useKnownAlerts(useLocalAlerts()).here.map((a) => a.id));
    return null;
  };
  const root = createRoot(box);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  const first = shown.splice(0).at(-1);
  vi.setSystemTime(START + 1000);
  await act(async () => {
    then(client);
    await new Promise((r) => setTimeout(r, 5)); // the queries tell in the next round
  });
  await act(async () => root.unmount());
  client.clear();
  return { first, then: shown.at(-1), times: shown.length };
}

it("shows a warning at once that comes with the answer for a place left meanwhile", async () => {
  expect(await drawn(list(-10), (client) => putLocal(client, LEFT)(list(0, TORNADO)))).toMatchObject({ first: [], then: ["tor"] });
});

it("takes one away that's over by the answer for a place a few steps away", async () => {
  expect(await drawn(list(-10, TORNADO), (client) => putLocal(client, STEP)(list(0)))).toMatchObject({ first: ["tor"], then: [] });
});

it("isn't drawn again for anything else that comes in", async () => {
  const other = await drawn(list(-10, TORNADO), (client) => {
    client.setQueryData(["forecast"], {});
    client.setQueryData(qk.nationalAlerts, list(0));
  });
  expect(other).toMatchObject({ first: ["tor"], times: 0 });
});

it("keeps what is known when a far place's answer has nothing for this one", async () => {
  const { first, then } = await drawn(list(0, TORNADO), (client) => putLocal(client, FAR)(list(0)));
  expect([first, then ?? first]).toEqual([["tor"], ["tor"]]);
});
