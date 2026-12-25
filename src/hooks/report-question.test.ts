import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LSR_HOURS, stormReportsPath } from "@/lib/early";
import { qk, readEarlyStorms } from "./queries";

/** The code never comes, and never fails either: a line that hangs. */
vi.mock("@/lib/report-changes", () => new Promise(() => {}));

const list = (version: string) => ({ reports: [], hours: LSR_HOURS, updated: "2026-05-06T20:00:00.000Z", version });

describe("asking for the storm reports again", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("loads the whole list when the code for the changes doesn't come within five seconds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const path = stormReportsPath(LSR_HOURS);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", { __early: { [path]: { answer: Promise.resolve(Response.json(list("new"))), at: performance.now(), clock: Date.now(), stop: () => {} } } });
    const qc = new QueryClient();
    const key = qk.stormReports(LSR_HOURS);
    qc.setQueryData(key, list("old"), { updatedAt: 1 });
    readEarlyStorms(qc);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(qc.getQueryData(key)).toEqual(list("old"));
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
    await vi.waitFor(() => expect(qc.getQueryData(key)).toEqual(list("new")));
    qc.clear();
  });
});
