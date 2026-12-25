import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { nearbyFeed } from "@/components/community/nearby-feed";
import { qk } from "@/hooks/queries";
import { OFFICIAL_HOURS } from "@/hooks/use-official-near";
import { useAppStore } from "@/store/app-store";
import { NearbyReports } from "./nearby-reports";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => {} }) }));

const { location: place, radiusKm } = useAppStore.getInitialState();
const NOW = Date.now();
const draw = (client: QueryClient) => renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(NearbyReports, { now: NOW })));

afterEach(() => {
  onlineManager.setOnline(true);
  useAppStore.getInitialState().hydrated = false;
});

it("says that there are no reports only once both have answered, not while a page without a connection waits to ask", () => {
  useAppStore.getInitialState().hydrated = true;
  onlineManager.setOnline(false);
  const client = new QueryClient();
  client.setQueryData(qk.posts(nearbyFeed(place, radiusKm)), { pages: [{ posts: [] }], pageParams: [""] });
  expect(draw(client)).toContain("Loading reports");
  expect(draw(client)).not.toMatch(/No reports within|Checked/);
  client.setQueryData(["stormReports", "near", place.lat.toFixed(1), place.lon.toFixed(1), Math.round(radiusKm)], { reports: [], hours: OFFICIAL_HOURS }, { updatedAt: NOW - 180 * 60_000 });
  expect(draw(client)).toMatch(/No reports within .*Checked 3 hr ago/);
});

it("an answer from after the page's last minute was checked just now, not in a minute", () => {
  useAppStore.getInitialState().hydrated = true;
  const client = new QueryClient();
  client.setQueryData(qk.posts(nearbyFeed(place, radiusKm)), { pages: [{ posts: [] }], pageParams: [""] });
  client.setQueryData(["stormReports", "near", place.lat.toFixed(1), place.lon.toFixed(1), Math.round(radiusKm)], { reports: [], hours: OFFICIAL_HOURS }, { updatedAt: NOW + 50_000 });
  expect(draw(client)).toContain("Checked just now.");
});
