import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { plainSpotterAlert } from "@/lib/warngen/plain";
import { WARN_KINDS, WARN_PRODUCTS } from "@/lib/warngen/products";
import type { SpotterWarningDto } from "@/lib/warngen/schema";

const file = vi.hoisted(() => {
  let come = () => {};
  const there = new Promise<void>((ok) => (come = ok));
  return { there, come };
});
/** The code hangs until `file.come()`. */
vi.mock("@/lib/warngen/alerts", async (original) => {
  await file.there;
  return original();
});
const { spotterWordsQuery } = await import("./use-map-alerts");

const T = Date.UTC(2026, 4, 6, 20);
const warning = {
  id: "w1", kind: "TOR", number: 3, basis: "observed", threat: "base", issuedAt: T, updatedAt: T, expiresAt: T + 1_800_000, cancelledAt: null, status: "active", locations: ["Norman"], hail: null, wind: null, tornadoPossible: false,
  motion: null, storm: null, issuer: { username: "sam", displayName: "Sam" }, polygon: [[-98, 35], [-97, 35], [-97, 36], [-98, 35]],
} as unknown as SpotterWarningDto;

it("a spotter's warning is on the map without its text while the code for that hangs, and gets it once that's there", async () => {
  vi.useFakeTimers();
  try {
    const watch = new QueryObserver(new QueryClient(), spotterWordsQuery);
    const stop = watch.subscribe(() => {});
    const now = () => watch.getCurrentResult().data?.of(warning);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(now()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(now()).toMatchObject({ id: "spotter-w1", event: "Spotter Tornado Warning", source: "spotter", geometry: { type: "Polygon" }, description: "" });
    file.come();
    vi.useRealTimers();
    await import("@/lib/warngen/alerts");
    vi.useFakeTimers();
    await watch.refetch();
    expect(now()).toMatchObject({ id: "spotter-w1", description: expect.stringContaining("Norman") });
    stop();
  } finally {
    vi.useRealTimers();
  }
});

it("asks for that code again only while it's missing", () => {
  expect(spotterWordsQuery.refetchInterval({ state: { data: { of: plainSpotterAlert } } })).toBe(10_000);
  expect(spotterWordsQuery.refetchInterval({ state: { data: { of: () => plainSpotterAlert(warning) } } })).toBe(false);
});

it("the plain one has the products' names and colors", () => {
  for (const kind of WARN_KINDS) {
    const { event, color } = plainSpotterAlert({ ...warning, kind });
    expect([event, color]).toEqual([`Spotter ${WARN_PRODUCTS[kind].label}`, WARN_PRODUCTS[kind].color]);
  }
});
