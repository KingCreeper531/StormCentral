import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { getJson } from "@/lib/api/http";
import { trueNow } from "@/lib/feeds/true-time";
import { useAppStore } from "@/store/app-store";
import { waterFor } from "./alert-checks";

vi.mock("@/lib/api/http", async (real) => ({ ...(await real<typeof import("@/lib/api/http")>()), getJson: vi.fn() }));
afterEach(() => vi.mocked(getJson).mockReset());

const place = { name: "Norman, OK", lat: 35.22, lon: -97.44 };
const site = (id: string, lat: number, tempC: number, change24h: number) => ({ id, name: id, lat, lon: -97.44, distanceKm: 1, gageHeight: null, waterTemp: { latest: tempC, latestTime: new Date(trueNow()).toISOString() }, discharge: { change24h } });
const answer = (rivers: () => Promise<unknown>) => vi.mocked(getJson).mockImplementation((url: string) => (url.startsWith("/api/rivers") ? rivers() : Promise.resolve({ gauges: [], leftOut: [] })) as never);

it("a bite index alert asks what the page asks, once for both, and minds the picked gauge", async () => {
  answer(async () => ({ sites: [site("near", 35.25, 9, 0.5), site("picked", 35.3, 12, 0)], source: "usgs-ogc" }));
  const qc = new QueryClient();
  expect(await waterFor(qc, place)).toEqual({ tempC: 9, flowChange24h: 0.5 });
  useAppStore.setState({ riverGauges: [{ id: "picked", lat: place.lat, lon: place.lon }] });
  expect(await waterFor(qc, place)).toEqual({ tempC: 12, flowChange24h: 0 });
  expect(getJson).toHaveBeenCalledTimes(2);
});

it("does without USGS when it doesn't answer", async () => {
  answer(() => Promise.reject(new Error("503")));
  expect(await waterFor(new QueryClient(), place)).toEqual({ tempC: null, flowChange24h: null });
});
