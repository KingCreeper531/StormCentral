import { describe, expect, it } from "vitest";
import { neverLoaded } from "./never-loaded";

describe("neverLoaded", () => {
  it("stays true while a new try runs, so its button stays", () => {
    expect(neverLoaded({ errorUpdateCount: 1, fetchStatus: "idle" })).toBe(true);
    expect(neverLoaded({ errorUpdateCount: 1, fetchStatus: "fetching" })).toBe(true);
  });

  it("is true at once without a connection, not during the first load, and never with something to show", () => {
    expect(neverLoaded({ errorUpdateCount: 0, fetchStatus: "paused" })).toBe(true);
    expect(neverLoaded({ errorUpdateCount: 0, fetchStatus: "fetching" })).toBe(false);
    expect(neverLoaded({ data: {}, errorUpdateCount: 3, fetchStatus: "idle" })).toBe(false);
  });
});
