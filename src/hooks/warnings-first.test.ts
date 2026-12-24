import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { askWarningsFirst, qk } from "./queries";
import { urlLocation } from "./use-url-sync";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" as const };
const LINK = "?lat=30.4383&lon=-84.2807&name=Tallahassee";
const saved = (location: unknown) => JSON.stringify({ state: { location }, version: 1 });

afterEach(() => vi.unstubAllGlobals());

async function asks(settings: string | null, pathname = "/", search = "") {
  vi.stubGlobal("window", { location: { pathname, search } });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("not in this test")));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await askWarningsFirst(client, settings);
  return client.getQueryCache().getAll().map((q) => q.queryKey);
}

it("asks for the warnings of the place that opens, not of the saved one behind a link", async () => {
  expect(await asks(saved(TULSA))).toEqual([qk.localAlerts(TULSA)]);
  expect(await asks(saved(TULSA), "/", LINK)).toEqual([qk.localAlerts(urlLocation(new URLSearchParams(LINK), TULSA)!)]);
  expect(await asks(saved(TULSA), "/settings", LINK)).toEqual([qk.localAlerts(TULSA)]);
});

it("asks for the place the app starts with when there's none saved, or not a readable one", async () => {
  for (const settings of [null, "not json", "null", saved(null), saved({ lat: "x", lon: 1 })]) expect(await asks(settings), String(settings)).toEqual([qk.localAlerts(DEFAULT_LOCATION)]);
});
