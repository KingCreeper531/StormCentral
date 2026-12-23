import { describe, expect, it } from "vitest";
import { plan, stillNews, type Cache } from "./retry";

const at = (s: string) => Date.parse(s);
let n = 0;
const cache = (key: string, created_at: string): Cache => ({ id: ++n, key, created_at });

describe("making a video again when no voice could read it", () => {
  it("starts the kind again every hour until it's posted", () => {
    const m = cache("shorts-retry-snow-101", "2026-12-22T14:58:00Z");
    expect(plan([m], at("2026-12-22T15:25:00Z"))).toEqual({ retry: ["snow"], drop: [] });
    expect(plan([m], at("2026-12-22T21:25:00Z"))).toEqual({ retry: ["snow"], drop: [] });
    const posted = cache("shorts-posted-et-snow-2026-12-22", "2026-12-22T21:31:00Z");
    expect(plan([m, posted], at("2026-12-22T22:25:00Z"))).toEqual({ retry: [], drop: [m.id] });
  });

  it("starts a kind once however often it failed, and isn't stopped by yesterday's post", () => {
    const a = cache("shorts-retry-outlook-101", "2026-12-22T14:20:00Z");
    const b = cache("shorts-retry-outlook-102", "2026-12-22T15:30:00Z");
    const yesterday = cache("shorts-posted-et-outlook-2026-12-21", "2026-12-21T14:20:00Z");
    expect(plan([a, b, yesterday], at("2026-12-22T16:25:00Z"))).toEqual({ retry: ["outlook"], drop: [a.id] });
  });

  it("stops when the news is old", () => {
    // 5 PM Eastern for the morning outlook; the end of the day for the others.
    expect(stillNews("outlook", at("2026-12-22T14:20:00Z"), at("2026-12-22T21:25:00Z"))).toBe(true);
    expect(stillNews("outlook", at("2026-12-22T14:20:00Z"), at("2026-12-22T22:25:00Z"))).toBe(false);
    expect(stillNews("snow", at("2026-12-22T14:58:00Z"), at("2026-12-23T04:25:00Z"))).toBe(true);
    expect(stillNews("snow", at("2026-12-22T14:58:00Z"), at("2026-12-23T05:25:00Z"))).toBe(false);
    // The recap, made near midnight, until the storm day it covers is over.
    expect(stillNews("recap", at("2026-12-23T04:20:00Z"), at("2026-12-23T11:25:00Z"))).toBe(true);
    expect(stillNews("recap", at("2026-12-23T04:20:00Z"), at("2026-12-23T12:25:00Z"))).toBe(false);
    // A lesson keeps for its week.
    expect(stillNews("lesson", at("2026-12-23T18:50:00Z"), at("2026-12-28T18:25:00Z"))).toBe(true);
    expect(stillNews("lesson", at("2026-12-23T18:50:00Z"), at("2026-12-30T18:25:00Z"))).toBe(false);
    const m = cache("shorts-retry-weekly-101", "2026-12-20T14:50:00Z");
    expect(plan([m], at("2026-12-21T15:25:00Z"))).toEqual({ retry: [], drop: [m.id] });
  });
});
