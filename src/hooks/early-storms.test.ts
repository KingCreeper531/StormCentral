import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORM_CELLS_PATH, stormReportsPath } from "@/lib/early";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { qk, readEarlyStorms } from "./queries";

const early = (body: unknown) => ({ answer: Promise.resolve(Response.json(body)), at: performance.now() });

/** A page that asked early for `asked`; `load` is what happens once it has loaded. */
function page(asked: Record<string, unknown> | undefined, loaded = true) {
  const waiting: (() => void)[] = [];
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { __early: asked, addEventListener: (_: string, f: () => void) => waiting.push(f), removeEventListener: (_: string, f: () => void) => waiting.splice(waiting.indexOf(f), 1) });
  vi.stubGlobal("document", { readyState: loaded ? "complete" : "loading" });
  return { fetch, waiting, load: () => waiting.splice(0).forEach((f) => f()) };
}

describe("readEarlyStorms", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads what's asked for by now before the page has loaded, and the rest then", async () => {
    const asked: Record<string, unknown> = { [stormReportsPath(LSR_HOURS)]: early({ reports: [1] }), [STORM_CELLS_PATH]: null };
    const { fetch, waiting, load } = page(asked, false);
    const qc = new QueryClient();
    const stop = readEarlyStorms(qc);
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormReports(LSR_HOURS))).toEqual({ reports: [1] }));
    expect(qc.getQueryState(qk.stormCells)).toBeUndefined();
    asked[STORM_CELLS_PATH] = early({ cells: [2] });
    load();
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormCells)).toEqual({ cells: [2] }));
    expect(fetch).not.toHaveBeenCalled();
    stop();
    expect(waiting).toEqual([]);
  });

  it("has the reports and storms asked for with the page ready before the radar is drawn, without asking again", async () => {
    const { fetch } = page({ [stormReportsPath(LSR_HOURS)]: early({ reports: [1] }), [STORM_CELLS_PATH]: early({ cells: [2] }) });
    const qc = new QueryClient();
    readEarlyStorms(qc);
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormCells)).toEqual({ cells: [2] }));
    expect(qc.getQueryData(qk.stormReports(LSR_HOURS))).toEqual({ reports: [1] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks for nothing on a page that didn't", () => {
    const { fetch } = page(undefined);
    const qc = new QueryClient();
    readEarlyStorms(qc);
    expect(qc.getQueryCache().getAll()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
