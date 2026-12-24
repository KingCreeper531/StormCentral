import { describe, expect, it } from "vitest";
import { noNewScans } from "./use-volume-list";

const fine = { isError: false, isPaused: false };
const failed = { isError: true, isPaused: false };
const offline = { isError: false, isPaused: true };

describe("a radar's list of scans", () => {
  it("has stopped only when neither the archive nor the live scans can be asked", () => {
    expect(noNewScans(failed, failed)).toBe(true);
    expect(noNewScans(offline, offline)).toBe(true);
    // The connection is back: the live scans are asked every 15 seconds, the archive every 90.
    expect(noNewScans(failed, fine)).toBe(false);
    // The archive alone is late, but has them all.
    expect(noNewScans(fine, failed)).toBe(false);
  });
  it("has no new ones to wait for in the past", () => {
    expect(noNewScans(failed, null)).toBe(false);
  });
});
