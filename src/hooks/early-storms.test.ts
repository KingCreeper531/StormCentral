import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORM_CELLS_PATH, stormReportsPath } from "@/lib/early";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { qk, readEarlyStorms } from "./queries";

const early = (body: unknown) => ({ answer: Promise.resolve(Response.json(body)), at: performance.now() });

describe("readEarlyStorms", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the reports and storms asked for with the page ready before the radar is drawn, without asking again", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", { __early: { [stormReportsPath(LSR_HOURS)]: early({ reports: [1] }), [STORM_CELLS_PATH]: early({ cells: [2] }) } });
    const qc = new QueryClient();
    readEarlyStorms(qc);
    await vi.waitFor(() => expect(qc.getQueryData(qk.stormCells)).toEqual({ cells: [2] }));
    expect(qc.getQueryData(qk.stormReports(LSR_HOURS))).toEqual({ reports: [1] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks for nothing on a page that didn't", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", {});
    const qc = new QueryClient();
    readEarlyStorms(qc);
    expect(qc.getQueryCache().getAll()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
