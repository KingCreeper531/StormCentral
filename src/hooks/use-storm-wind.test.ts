import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Level2Volume } from "@/lib/pro/nexrad/aws";
import type { Sweep } from "@/lib/pro/nexrad/sweep";
import { useStormWind, type ShownEcho, type StormWindState } from "./use-storm-wind";

// Rendered without a browser: what the hook would ask for is in the query cache, and nothing is sent.

const metered = vi.hoisted(() => ({ isMetered: vi.fn(() => false) }));
vi.mock("@/lib/metered", () => metered);

const minute = 60_000;
/** Beauregard, March 3, 2019: KMXX is near, KEOX and KFFC are farther. */
const point = { lat: 32.49, lon: -85.39 };
const start = Date.UTC(2019, 2, 3, 20, 1);
const until = start + 6 * minute;
const volume = (icao: string, after: number, bytes = 8e6): Level2Volume => ({ time: start + after * minute, files: { url: `${icao}@${after}` }, bytes, done: true });
const sweep = { time: start, nRadials: 720, elevation: 0.5 } as Sweep;
const echo: ShownEcho = { files: { url: "KMXX@0" }, sweeps: [sweep] };

describe("the wind inside a storm from two radars", () => {
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient();
    metered.isMetered.mockReturnValue(false);
  });
  afterEach(() => client.clear());

  const run = (o: Partial<Parameters<typeof useStormWind>[0]> = {}) => {
    let got!: StormWindState;
    const Probe = () => {
      got = useStormWind({ on: true, point, echo, until, ms: 8, marked: null, known: null, ...o });
      return null;
    };
    renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Probe)));
    return got;
  };
  /** `patterns`: how each radar scans; null when that isn't known yet. */
  const lists = (all: Record<string, Level2Volume[]>, patterns: Record<string, number | null> = {}) => {
    for (const icao of ["KMXX", "KEOX", "KFFC", "KBMX"]) {
      client.setQueryData(["wind-list", icao, until], all[icao] ?? []);
      for (const v of all[icao] ?? []) if (patterns[icao] !== null) client.setQueryData(["wind-pattern", (v.files as { url: string }).url], patterns[icao] ?? 212);
    }
  };
  /** What it wants loaded: enabled queries by name. */
  const wanted = () =>
    client
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.data === undefined && (q.options as { enabled?: boolean }).enabled !== false)
      .map((q) => q.queryKey.slice(0, 2).join(" "))
      .sort();

  it("asks for nothing while it's off", () => {
    lists({ KMXX: [volume("KMXX", 0)], KEOX: [volume("KEOX", 3)] });
    client.clear();
    expect(run({ on: false })).toEqual({ state: "off" });
    expect(wanted()).toEqual([]);
  });

  it("looks for the radars' volumes, then loads the two nearest in time", () => {
    expect(run().state).toBe("loading");
    expect(wanted().every((q) => q.startsWith("wind-list "))).toBe(true);
    expect(wanted()).toContain("wind-list KEOX");

    lists({ KMXX: [volume("KMXX", -12), volume("KMXX", -6, 16e6), volume("KMXX", -2), volume("KMXX", 0)], KEOX: [volume("KEOX", -7), volume("KEOX", -2), volume("KEOX", 3), volume("KEOX", 9)], KFFC: [volume("KFFC", 1)] });
    const got = run();
    // KMXX's is on screen already; an eighth of the one before from each radar tells the storm's motion, and of the one before that whether it's clear.
    expect(got).toMatchObject({ state: "loading", bytes: 8e6 + 2e6 + 1e6 + 1e6, radars: [{ icao: "KMXX", time: start }, { icao: "KEOX", time: start - 2 * minute }] });
    expect(wanted()).toEqual(["vol3d KEOX@-2", "vol3d KMXX@0", "vol3d-vel KEOX@-2", "vol3d-vel KMXX@0"]);
    // Once their echo is there, how it moved since the volume before, each on its own.
    for (const name of ["KEOX@-2", "KMXX@0"]) client.setQueryData(["vol3d", name], { sweeps: [sweep], complete: true });
    run();
    expect(client.getQueryCache().findAll({ queryKey: ["wind-motion"] }).map((q) => q.queryKey.slice(1, 3)).slice(-2)).toEqual([["KMXX@0", "KMXX@-6"], ["KEOX@-2", "KEOX@-7"]]);
  });

  it("asks how the radars scan before it loads their volumes", () => {
    const all = { KMXX: [volume("KMXX", 0)], KEOX: [volume("KEOX", 3)] };
    lists(all, { KEOX: null });
    expect(run()).toMatchObject({ state: "loading", radars: [{ icao: "KMXX" }, { icao: "KEOX" }] });
    expect(wanted()).toEqual(["wind-pattern KEOX@3"]);
    // Slowly, for snow and clear air: a whole area of its wind can be wrong then.
    lists(all, { KEOX: 34 });
    expect(run()).toMatchObject({ state: "no", no: { why: "slow", icao: "KEOX" } });
    // Another radar does as well.
    lists({ ...all, KFFC: [volume("KFFC", 1)] }, { KEOX: 31 });
    expect(run()).toMatchObject({ state: "loading", radars: [{ icao: "KMXX" }, { icao: "KFFC" }] });
  });

  const drawn = { headingDeg: 65, speedKt: 45, origin: { ...point, t: start } };
  it("needs no earlier volume when somebody drew the storm's motion", () => {
    lists({ KMXX: [volume("KMXX", -6), volume("KMXX", 0)], KEOX: [volume("KEOX", -3), volume("KEOX", 3)] });
    expect(run({ marked: drawn })).toMatchObject({ state: "loading", bytes: 8e6 });
    expect(wanted().some((q) => q.startsWith("wind-motion"))).toBe(false);
  });

  it("follows the echo when the motion was drawn for another day, another storm or by a slip of the hand", () => {
    lists({ KMXX: [volume("KMXX", -6), volume("KMXX", 0)], KEOX: [volume("KEOX", -7), volume("KEOX", -2)] });
    const others = [{ ...drawn, origin: { ...point, t: start + 7 * 365 * 24 * 60 * minute } }, { ...drawn, origin: { lat: 34, lon: -85.4, t: start } }, { ...drawn, speedKt: 262 }];
    for (const marked of others) expect(run({ marked })).toMatchObject({ state: "loading", bytes: 8e6 + 2e6 });
  });

  it("follows the echo with one radar when the other has no volume from before", () => {
    lists({ KMXX: [volume("KMXX", 0)], KEOX: [volume("KEOX", -7), volume("KEOX", -2)] });
    for (const name of ["KEOX@-2", "KMXX@0"]) client.setQueryData(["vol3d", name], { sweeps: [sweep], complete: true });
    run();
    expect(client.getQueryCache().findAll({ queryKey: ["wind-motion"] }).map((q) => q.queryKey.slice(1, 3)).slice(-1)).toEqual([["KEOX@-2", "KEOX@-7"]]);
  });

  it("can be tried again when a radar's list couldn't be loaded, instead of calling that radar silent", async () => {
    // It isn't asked again by itself in here.
    client.setDefaultOptions({ queries: { retryOnMount: false } });
    const refused = async (others: Record<string, Level2Volume[]>) => {
      lists(others);
      client.removeQueries({ queryKey: ["wind-list", "KEOX"] });
      await client.prefetchQuery({ queryKey: ["wind-list", "KEOX", until], retry: false, queryFn: () => Promise.reject(new Error("403")) });
    };
    await refused({ KMXX: [volume("KMXX", 0)] });
    expect(run()).toMatchObject({ state: "failed" });
    // With another pair there's no need for it.
    await refused({ KMXX: [volume("KMXX", 0)], KFFC: [volume("KFFC", 1)] });
    expect(run()).toMatchObject({ state: "loading", radars: [{ icao: "KMXX" }, { icao: "KFFC" }] });
  });

  it("asks first on a connection that may cost money, and loads nothing until then", () => {
    metered.isMetered.mockReturnValue(true);
    lists({ KMXX: [volume("KMXX", 0)], KEOX: [volume("KEOX", 3)] });
    expect(run()).toMatchObject({ state: "ask", bytes: 8e6 });
    expect(wanted()).toEqual([]);
  });

  it("says why not, without loading a volume", () => {
    lists({ KMXX: [volume("KMXX", 0)] });
    expect(run()).toMatchObject({ state: "no", no: { why: "silent", icao: "KEOX", last: null } });
    // Out west there's one radar.
    expect(run({ point: { lat: 41, lon: -117.8 } })).toMatchObject({ state: "no", no: { why: "far" } });
    expect(wanted()).toEqual([]);
  });
});
