import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import { keepWarnings } from "@/lib/kept-warnings";
import { knownAt, oldestSince } from "@/lib/warnings-age";
import { useAppStore } from "@/store/app-store";
import { qk, showKeptWarnings } from "./queries";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" as const };
const NORMAN = { ...TULSA, lat: 35.2226, lon: -97.4395, name: "Norman, OK" };
const MIN = 60_000;
const list = (id: string, now: number, ends: number) => ({ updated: "", old: 30, alerts: [{ id, event: "Tornado Warning", sent: "", ends: new Date(now + ends * MIN).toISOString() } as unknown as WeatherAlert] }) as AlertsResponse;

afterEach(() => {
  vi.unstubAllGlobals();
  setClock(0, false);
});

function opened(): { client: QueryClient; now: number } {
  vi.stubGlobal("window", { localStorage: {} });
  useAppStore.setState({ location: TULSA });
  return { client: new QueryClient(), now: Date.now() };
}

it("shows the warning a phone had before the app was put away, as old as it is", () => {
  const { client, now } = opened();
  keepWarnings(qk.localAlerts(TULSA), now - 7 * MIN, list("a", now, 20));
  showKeptWarnings(client);
  const state = client.getQueryState<AlertsResponse>(qk.localAlerts(TULSA))!;
  expect(state.data!.alerts.map((a) => a.id)).toEqual(["a"]);
  expect(oldestSince([state], now)).toBe(knownAt(state));
  expect(knownAt(state)).toBe(now - 7 * MIN - 1000);
});

it("never puts it over an answer, nor under another place's name", () => {
  const { client, now } = opened();
  keepWarnings(qk.localAlerts(TULSA), now - 7 * MIN, list("old", now, 20));
  const none = { updated: "", alerts: [] } as AlertsResponse;
  client.setQueryData(qk.localAlerts(TULSA), none);
  showKeptWarnings(client);
  expect(client.getQueryData(qk.localAlerts(TULSA))).toEqual(none);
  useAppStore.setState({ location: NORMAN });
  showKeptWarnings(client);
  expect(client.getQueryData(qk.localAlerts(NORMAN))).toBeUndefined();
});
