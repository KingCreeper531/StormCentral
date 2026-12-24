import type { AlertCategory, AlertSettings } from "../alerting/types";
import type { NativeNight, NightProblem } from "./storm-alerts";

/** How long after the button the test rings (NightAlarm.java TEST_IN_MS, and a moment to start). */
const TEST_IN_MS = 10_000;
/** Then it should have. */
const LATE_MS = 25_000;

/** The groups of the settings with a warning in them that the alarm rings for (WarningRules.java `category`). */
const KINDS = ["tornado", "wind", "flood"] as const satisfies readonly AlertCategory[];

/** What the app's own settings keep the alarm from: nothing is told about there, so it can't ring for it. */
export const nightMuted = (settings: Pick<AlertSettings, "categories">): AlertCategory[] => KINDS.filter((k) => settings.categories?.[k] === false);

/** With the rest it's quiet, late or without its screen. */
const SILENT: readonly NightProblem[] = ["unused", "notifications", "channel", "silence", "noAlarms", "volume", "restricted", "offline"];

/** Whether it won't ring like this, or not in time. `fast`: our server wakes the phone; without it all hangs on the regular checks. */
export const nightSilent = (p: NightProblem, fast: boolean) => SILENT.includes(p) || (p === "battery" && !fast);

/** Where the last test is: seconds until it rings, "now", "rang", or "missed". */
export function nightTest(test: NativeNight["test"], now: number): number | "now" | "rang" | "missed" | null {
  if (!test) return null;
  if (test.rang != null) return "rang";
  const left = test.at + TEST_IN_MS - now;
  // A phone's clock that was set back: nothing to count.
  if (left > TEST_IN_MS + 2000) return null;
  // The page's clock ticks once a second, so it can still be before the button.
  if (left > 500) return Math.ceil(Math.min(left, TEST_IN_MS) / 1000);
  return now - test.at < LATE_MS ? "now" : "missed";
}
