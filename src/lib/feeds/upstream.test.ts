import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_WAIT_MS, MAX_WAITING, PLACE_SLOTS, setUpstreamTransport, SLOTS, upstreamJson } from "./upstream";

const NWS = "https://api.weather.gov/alerts/active";
const open: { url: string; answer: () => void }[] = [];
const urls = () => open.map((o) => o.url);

beforeEach(() => {
  vi.useFakeTimers();
  open.length = 0;
  setUpstreamTransport((url) => new Promise((resolve) => open.push({ url, answer: () => resolve({ url }) })));
});
afterEach(async () => {
  // Hand every turn back: the counts are the process's.
  for (let i = 0; i < 2_000 && open.length; i++) {
    open.shift()!.answer();
    await vi.advanceTimersByTimeAsync(0);
  }
  vi.useRealTimers();
});

describe("requests to one service", () => {
  it("are only so many at a time, however many places are asked for", async () => {
    for (let i = 0; i < 100; i++) upstreamJson(`${NWS}?point=${i},-97`).catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toHaveLength(PLACE_SLOTS);
    open.shift()!.answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toHaveLength(PLACE_SLOTS);
  });

  it("always leave room for the warnings everybody shares", async () => {
    for (let i = 0; i < 100; i++) upstreamJson(`${NWS}?point=${i},-97`).catch(() => {});
    upstreamJson(`${NWS}?event=Tornado%20Warning`).catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(urls().at(-1)).toContain("Tornado");
    // Even when those slots are taken as well, they're next.
    for (let i = open.length; i < SLOTS; i++) upstreamJson(`${NWS}?event=${i}`).catch(() => {});
    upstreamJson(`${NWS}?event=next`).catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(open).toHaveLength(SLOTS);
    open.shift()!.answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(urls().at(-1)).toContain("event=next");
  });

  it("say at once, or within seconds, that there is no turn to be had", async () => {
    const said: string[] = [];
    for (let i = 0; i < 3_000; i++) upstreamJson(`${NWS}?point=${i},-97`).catch((err: Error) => said.push(err.message));
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toHaveLength(3_000 - PLACE_SLOTS - MAX_WAITING);
    expect(said[0]).toMatch(/api\.weather\.gov/);
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(said).toHaveLength(3_000 - PLACE_SLOTS);
  });

  it("each get their turn when many places come at once", async () => {
    const got = Promise.all(Array.from({ length: 1_000 }, (_, i) => upstreamJson(`${NWS}?point=${i},-97`)));
    // Each answer takes a fifth of a second.
    for (let t = 0; t < 45; t++) {
      await vi.advanceTimersByTimeAsync(200);
      for (const o of open.splice(0)) o.answer();
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(await got).toHaveLength(1_000);
  });

  it("don't wait for another service's", async () => {
    for (let i = 0; i < 100; i++) upstreamJson(`${NWS}?point=${i},-97`).catch(() => {});
    upstreamJson("https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson").catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(urls().at(-1)).toContain("mesonet");
  });
});
