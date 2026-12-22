import { describe, expect, it } from "vitest";
import { agoInText, timeAgo } from "./time";
import { agoLabel } from "@/components/radar/time-bar";
import { translator } from "./i18n/core";

const NOW = Date.UTC(2026, 3, 20, 0, 35);

describe("timeAgo", () => {
  it("gives a scan the same age as the radar's time bar, half minutes included", () => {
    const t = translator("en");
    for (let s = 60; s < 3570; s += 30) expect(agoInText(NOW - s * 1000, NOW, t), `${s} s`).toBe(agoLabel(NOW - s * 1000, NOW, t));
  });

  it("rounds the same way ahead of now", () => {
    expect(timeAgo(NOW + 450_000, NOW)).toMatch(/8 min/);
  });
});
