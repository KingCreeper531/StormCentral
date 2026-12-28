import { warningFeatures } from "@/components/map/layers/warnings-style";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { plainSpotterAlert } from "@/lib/warngen/on-map";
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

it("a spotter's warning is there without its text as soon as asked, also when it's out already, and gets the text once that's there", async () => {
  vi.useFakeTimers();
  try {
    // As the map asks (useMapAlerts): one is out when the page opens.
    const client = new QueryClient();
    const [plain, worded] = [new QueryObserver(client, spotterWordsQuery(false)), new QueryObserver(client, spotterWordsQuery(true))];
    const stops = [plain, worded].map((o) => o.subscribe(() => {}));
    const now = () => (worded.getCurrentResult().data ?? plain.getCurrentResult().data)?.of(warning);
    const drawn = { id: "spotter-w1", event: "Spotter Tornado Warning", source: "spotter", geometry: { type: "Polygon" }, description: "" };
    await vi.waitFor(() => expect(now()).toMatchObject(drawn), { timeout: 1_000 });
    expect(worded.getCurrentResult().data).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5_100);
    // Late isn't failed: the panel goes on saying that it's loading.
    expect(worded.getCurrentResult().data?.late).toBe(true);
    expect(now()).toMatchObject(drawn);
    expect(now()?.noText).toBeUndefined();
    file.come();
    vi.useRealTimers();
    await import("@/lib/warngen/alerts");
    await worded.refetch();
    expect(now()).toMatchObject({ id: "spotter-w1", description: expect.stringContaining("Norman") });
    for (const stop of stops) stop();
  } finally {
    vi.useRealTimers();
  }
});

it("asks again only while the words are missing though they're needed, or the file failed", () => {
  const every = (state: { data?: { of: typeof plainSpotterAlert; late?: boolean }; status: string }) => spotterWordsQuery(true).refetchInterval({ state });
  expect(every({ data: { of: plainSpotterAlert, late: true }, status: "success" })).toBe(10_000);
  expect(every({ status: "error" })).toBe(10_000);
  expect(every({ data: { of: plainSpotterAlert, late: false }, status: "success" })).toBe(false);
});

it("the plain one has the products' names and colors", () => {
  for (const kind of WARN_KINDS) {
    const { event, color } = plainSpotterAlert({ ...warning, kind });
    expect(warningFeatures([plainSpotterAlert({ ...warning, kind })]).features[0]!.properties!.label).toBe(`SPOTTER ${{ TOR: "TOR", SVR: "SVR", FFW: "FFW", SQW: "SQW", SPS: "SWA" }[kind]}`);
    expect([event, color]).toEqual([`Spotter ${WARN_PRODUCTS[kind].label}`, WARN_PRODUCTS[kind].color]);
  }
});

it("the plain one already says how bad it is", () => {
  const tags = (more: Partial<SpotterWarningDto>) => plainSpotterAlert({ ...warning, ...more }).tags;
  expect(tags({ kind: "TOR", threat: "catastrophic" })).toEqual(["TORNADO EMERGENCY"]);
  expect(tags({ kind: "TOR", threat: "considerable" })).toEqual(["PDS"]);
  expect(tags({ kind: "FFW", threat: "catastrophic" })).toEqual(["FLASH FLOOD EMERGENCY"]);
  expect(tags({ kind: "SVR", threat: "destructive", tornadoPossible: true })).toEqual(["DESTRUCTIVE", "TORNADO POSSIBLE"]);
});
