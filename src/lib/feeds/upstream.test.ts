import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http";
import { alertsFeed } from "./alerts";
// What the feed loads when it first needs it: that takes real time, and the clock in these tests would run on meanwhile.
import "../abroad";
import "../us-lakes";
import "./everything";
import "./hazards";
import { FEWER_FOR_MS, FEWER_PLACE_SLOTS, MAX_WAIT_MS, MAX_WAITING, PICKED_SLOTS, PLACE_SLOTS, SLOTS } from "./turns";
import { setUpstreamTransport, upstreamJson } from "./upstream";

const NWS = "https://api.weather.gov/alerts/active";
const open: { url: string; answer: () => void; fail: (status: number) => void }[] = [];
const urls = () => open.map((o) => o.url);
const settle = () => vi.advanceTimersByTimeAsync(0);
const place = (i: number) => upstreamJson(`${NWS}?point=${i},-97`);
const shared = (name: string | number) => upstreamJson(`${NWS}?event=${name}`);
const one = (i: number) => upstreamJson(`https://api.weather.gov/alerts/urn:oid:${i}`, { picked: true });
const quiet = (n: number, ask: (i: number) => Promise<unknown>) => Array.from({ length: n }, (_, i) => void ask(i).catch(() => {}));
/** The service takes `ms` for each answer, for this long. */
const serve = async (ms: number, forMs: number, empty: unknown = { features: [] }) => {
  setUpstreamTransport(() => new Promise((r) => setTimeout(() => r(empty), ms)));
  await vi.advanceTimersByTimeAsync(forMs);
};

beforeEach(() => {
  vi.useFakeTimers();
  open.length = 0;
  setUpstreamTransport((url) => new Promise((resolve, reject) => open.push({ url, answer: () => resolve({ url }), fail: (status) => reject(new HttpError("no", status)) })));
});
afterEach(async () => {
  // Hand every turn back: the counts are the process's.
  for (let i = 0; i < 100 && open.length; i++) {
    for (const o of open.splice(0)) o.answer();
    await settle();
  }
  await vi.advanceTimersByTimeAsync(2 * FEWER_FOR_MS);
  vi.useRealTimers();
});

describe("requests to one service", () => {
  it("leave turns for what everybody shares, however many places are asked for", async () => {
    quiet(1_000, place);
    quiet(1, () => shared("Tornado%20Warning"));
    await settle();
    expect(open).toHaveLength(PLACE_SLOTS + 1);
    expect(urls().at(-1)).toContain("Tornado");
    // Even when those are taken as well, it's next.
    quiet(SLOTS - open.length, shared);
    quiet(1, () => shared("next"));
    await settle();
    expect(open).toHaveLength(SLOTS);
    open.shift()!.answer();
    await settle();
    expect(urls().at(-1)).toContain("event=next");
  });

  it("do what one visitor picked last, a few at a time", async () => {
    quiet(100, one);
    await settle();
    expect(open).toHaveLength(PICKED_SLOTS);
    quiet(PLACE_SLOTS, place);
    quiet(1, () => shared("Tornado%20Warning"));
    await settle();
    expect(open).toHaveLength(PICKED_SLOTS + PLACE_SLOTS + 1);
  });

  it("have the national list and every place's warnings beside a flood of single alerts", async () => {
    await serve(3_000, 0);
    const flood: Promise<unknown>[] = [];
    const wanted: Promise<unknown>[] = [];
    for (let s = 0; s < 20; s++) {
      for (let i = 0; i < 12; i++) flood.push(alertsFeed.load(new URLSearchParams({ id: `urn:oid:2.49.0.1.840.0.${s}.${i}.1` })).catch(() => "no"));
      for (let i = 0; i < 15; i++) wanted.push(alertsFeed.load(new URLSearchParams({ lat: `${30 + s / 10}`, lon: `${-97 - i / 10}` })));
      if (s === 5) wanted.push(alertsFeed.load(new URLSearchParams({ scope: "national" })));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await Promise.all(wanted)).toHaveLength(301);
    void flood;
  });

  it("answer 167 different places a second within the 15 seconds a browser waits", async () => {
    await serve(300, 0);
    let late = 0;
    const all: Promise<unknown>[] = [];
    for (let i = 0; i < 1_670; i++) {
      const at = Date.now();
      all.push(place(i).then(() => void (Date.now() - at > 14_000 && late++)));
      await vi.advanceTimersByTimeAsync(6);
    }
    await vi.advanceTimersByTimeAsync(15_000);
    await Promise.all(all);
    expect(late).toBe(0);
  });

  it("become fewer for a minute when the service says it's too much, and only then", async () => {
    quiet(1_000, place);
    await settle();
    open.shift()!.fail(500);
    await settle();
    expect(open).toHaveLength(PLACE_SLOTS);
    open.shift()!.fail(429);
    for (const o of open.splice(0)) o.answer();
    await settle();
    expect(open).toHaveLength(FEWER_PLACE_SLOTS);
    await vi.advanceTimersByTimeAsync(FEWER_FOR_MS);
    quiet(1_000, place);
    for (const o of open.splice(0)) o.answer();
    await settle();
    expect(open).toHaveLength(PLACE_SLOTS);
  });

  it("say at once, or within seconds, that there is no turn to be had, and don't ask twice", async () => {
    const said: string[] = [];
    for (let i = 0; i < 3_000; i++) place(i).catch((err: Error) => said.push(err.message));
    await settle();
    expect(said).toHaveLength(3_000 - PLACE_SLOTS - MAX_WAITING.place);
    expect(said[0]).toMatch(/api\.weather\.gov/);
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(said).toHaveLength(3_000 - PLACE_SLOTS);
  });

  it("don't wait for another service's", async () => {
    quiet(1_000, place);
    quiet(1, () => upstreamJson("https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson"));
    await settle();
    expect(urls().at(-1)).toContain("mesonet");
  });
});
