import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { forEveryApp, RUNNER_LABEL } from "./runner-bridge";

describe("background runner label", () => {
  it("matches capacitor.config.ts (and so the widget's SharedPreferences file)", () => {
    const cfg = readFileSync(path.resolve(import.meta.dirname, "../../../capacitor.config.ts"), "utf8");
    expect(cfg).toContain(`RUNNER_LABEL = "${RUNNER_LABEL}"`);
  });
});

it("tells the installed apps no weather code that they don't know: up to 0.10 they'd call a mostly cloudy day mixed", () => {
  const told = { days: [{ code: 4, pop: 4 }, { code: 61, left: { code: 4 } }], now: { code: 0 }, none: null };
  expect(forEveryApp(told)).toEqual({ days: [{ code: 3, pop: 4 }, { code: 61, left: { code: 3 } }], now: { code: 0 }, none: null });
  expect(forEveryApp(null)).toBeNull();
});
