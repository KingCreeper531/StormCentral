import { describe, expect, it } from "vitest";
import { plan, stillNews, type Cache } from "./retry";

const at = (s: string) => Date.parse(s);
let n = 0;
const cache = (key: string, created_at: string): Cache => ({ id: ++n, key, created_at });

describe("making a video again when no voice could read it", () => {
  it("starts the kind again every hour until it's posted", () => {
    const m = cache("shorts-retry-snow-2026-12-22-101", "2026-12-22T14:58:00Z");
    expect(plan([m], at("2026-12-22T15:25:00Z"))).toEqual({ retry: ["snow"], lost: [], drop: [] });
    expect(plan([m], at("2026-12-22T21:25:00Z"))).toEqual({ retry: ["snow"], lost: [], drop: [] });
    const posted = cache("shorts-posted-et-snow-2026-12-22", "2026-12-22T21:31:00Z");
    expect(plan([m, posted], at("2026-12-22T22:25:00Z"))).toEqual({ retry: [], lost: [], drop: [m.id] });
  });

  it("starts a kind once however often it failed, and isn't stopped by yesterday's post", () => {
    const a = cache("shorts-retry-outlook-2026-12-22-101", "2026-12-22T14:20:00Z");
    const b = cache("shorts-retry-outlook-2026-12-22-102", "2026-12-22T15:30:00Z");
    const yesterday = cache("shorts-posted-et-outlook-2026-12-21", "2026-12-21T14:20:00Z");
    expect(plan([a, b, yesterday], at("2026-12-22T16:25:00Z"))).toEqual({ retry: ["outlook"], lost: [], drop: [a.id] });
  });

  it("stops when the news is old", () => {
    // 5 PM Eastern for the morning outlook and the week ahead; the end of the day for the others.
    expect(stillNews("outlook", "2026-12-22", at("2026-12-22T21:25:00Z"))).toBe(true);
    expect(stillNews("outlook", "2026-12-22", at("2026-12-22T22:25:00Z"))).toBe(false);
    expect(stillNews("weekly", "2026-12-20", at("2026-12-20T21:25:00Z"))).toBe(true);
    expect(stillNews("weekly", "2026-12-20", at("2026-12-21T00:25:00Z"))).toBe(false);
    expect(stillNews("snow", "2026-12-22", at("2026-12-23T04:25:00Z"))).toBe(true);
    expect(stillNews("snow", "2026-12-22", at("2026-12-23T05:25:00Z"))).toBe(false);
    // A lesson keeps for its week, a seasonal outlook for three days.
    expect(stillNews("lesson", "2026-12-23", at("2026-12-28T18:25:00Z"))).toBe(true);
    expect(stillNews("lesson", "2026-12-23", at("2026-12-30T18:25:00Z"))).toBe(false);
    const s = cache("shorts-retry-seasonal-2026-12-101", "2026-12-17T15:10:00Z");
    expect(plan([s], at("2026-12-19T15:25:00Z")).retry).toEqual(["seasonal"]);
    expect(plan([s], at("2026-12-21T15:25:00Z"))).toEqual({ retry: [], lost: ["seasonal of 2026-12"], drop: [s.id] });
  });

  it("never makes a new day's recap out of last night's, even when the last try ended after 12Z", () => {
    // Dec 22's storm day ended at 12Z on the 23rd; that try started at 11:50 and gave up at 12:10.
    const m = cache("shorts-retry-recap-2026-12-22-101", "2026-12-23T12:10:00Z");
    expect(plan([m], at("2026-12-23T12:25:00Z"))).toEqual({ retry: [], lost: ["recap of 2026-12-22"], drop: [m.id] });
    expect(plan([m], at("2026-12-23T11:25:00Z")).retry).toEqual(["recap"]);
    // Nor starts one so late that the new run falls in the next day.
    expect(plan([m], at("2026-12-23T11:55:00Z")).retry).toEqual([]);
  });

  it("clears markers it can't read", () => {
    const m = cache("shorts-retry-snow-101", "2026-12-22T14:58:00Z");
    expect(plan([m], at("2026-12-22T15:25:00Z"))).toEqual({ retry: [], lost: [], drop: [m.id] });
  });
});
