import { expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { noDry } from "./extras";
import checks from "./no-dry-checks.json";

/** Android's briefing answers to the same list: WarningRulesTest.java. */
it.each(checks.alerts)("promises a dry day under it or not: $event from $onset", ({ event, onset, noDry: expected }) => {
  const a = { id: "a", event, onset, ends: checks.ends, expires: checks.ends, sent: checks.now, headline: null, description: "", tags: [], source: "nws", severity: "Severe" } as unknown as WeatherAlert;
  expect(noDry(a, Date.parse(checks.now))).toBe(expected);
});
