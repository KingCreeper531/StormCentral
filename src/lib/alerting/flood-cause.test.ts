import { expect, it } from "vitest";
import "../i18n/all";
import { CAUSES, floodSays } from "./flood-cause";
import checks from "./flood-cause-checks.json";

// Android: FloodCauseTest.java.
it.each(checks.lines)("$name", ({ line, event, considerable, es }) => {
  expect(floodSays(line, event, considerable, "es")).toBe(es);
});

it("has a line here for every cause, so that none is added in one language or on one side alone", () => {
  const checked = new Set(checks.lines.map((l) => l.says));
  expect(CAUSES.map(([, cause]) => cause).filter((c) => !checked.has(c))).toEqual([]);
  // A cause without Spanish would come out in English.
  for (const { es } of checks.lines) expect(es).not.toMatch(/\b(?:from|with|in the|flooding)\b/);
});
