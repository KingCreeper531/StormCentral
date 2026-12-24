import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askRest, STORM_CELLS_PATH, stormReportsPath } from "@/lib/early";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { qk, readEarlyStorms } from "./queries";

const early = (body: unknown) => ({ answer: Promise.resolve(Response.json(body)), at: performance.now() });

/** A page that asked early for `asked`; `rest`: for what it asks once the radar's code is in. */
function page(asked: Record<string, unknown> | undefined, rest?: () => void) {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { __early: asked, __earlyRest: rest });
  return { fetch };
}

describe("readEarlyStorms", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads what's asked for by now before the radar's code is in, and the rest then", async () => {
    const asked: Record<string, unknown> = { [stormReportsPath(LSR_HOURS)]: early({ reports: [1] }), [STORM_CELLS_PATH]: null };
    const { fetch } = page(asked, () => (asked[STORM_CELLS_PATH] = early({ cells: [2] })));
    const qc = new QueryClient();
    readEarlyStorms(qc);
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormReports(LSR_HOURS))).toEqual({ reports: [1] }));
    expect(qc.getQueryState(qk.stormCells)).toBeUndefined();
    askRest();
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormCells)).toEqual({ cells: [2] }));
    expect(fetch).not.toHaveBeenCalled();
    // Once: the head script has nothing more to ask for.
    expect(window.__earlyRest).toBeUndefined();

    // Somebody who has left meanwhile reads nothing.
    const other: Record<string, unknown> = { [STORM_CELLS_PATH]: null };
    page(other, () => (other[STORM_CELLS_PATH] = early({ cells: [3] })));
    const gone = new QueryClient();
    readEarlyStorms(gone)();
    askRest();
    expect(gone.getQueryCache().getAll()).toEqual([]);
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
