import { describe, expect, it } from "vitest";
import { Unavailable } from "./load";
import { mayPass, TOO_LONG_MS } from "./main";

describe("a run without data", () => {
  const now = Date.parse("2026-12-24T06:00:00Z");
  const published = (age: number) => ({ run: new Date(now - age).toISOString() });

  it("ends quietly when a file or a host is missing and the last outlook is from today", () => {
    expect(mayPass(new Unavailable("no radar mosaic"), published(2 * 3_600_000), now)).toBe(true);
  });

  it("fails for what a person has to fix, or once nothing has come for a day", () => {
    expect(mayPass(new Error("The radar mosaic's grid has changed"), published(3_600_000), now)).toBe(false);
    expect(mayPass(new Unavailable("no radar mosaic"), published(TOO_LONG_MS + 1), now)).toBe(false);
    expect(mayPass(new Unavailable("no radar mosaic"), null, now)).toBe(false);
  });
});
