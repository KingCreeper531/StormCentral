"use client";

import type { WidgetSnapshot } from "../alerting/engine";
import { STORED_KEY, type StoredForecast } from "../stored-forecast";
import type { WatchConfig } from "../alerting/types";
import { CLOUDY, MOSTLY_CLOUDY } from "../weather/sky";

/**
 * Android only: hands the alert configuration to the background runner, which
 * checks warnings and custom alerts about every 15 minutes even while the app
 * is closed, and keeps the home-screen widget's data fresh.
 *
 * Must match `RUNNER_LABEL` in capacitor.config.ts (tested in runner-bridge.test.ts).
 */
export const RUNNER_LABEL = "io.github.kingcreeper531.stormcentral.alerts";

/** Its module, never the plugin itself: a plugin has an answer to every name, `then` too, and whoever waits for one waits forever. */
const runner = () => import("@capacitor/background-runner");

/**
 * Writes straight to the runner's storage (SharedPreferences named after
 * RUNNER_LABEL), which the background runner and the home-screen widget both
 * read. This doesn't depend on the runner's JavaScript being up.
 */
export async function writeShared(entries: Record<string, string>) {
  const { Preferences } = await import("@capacitor/preferences");
  await Preferences.configure({ group: RUNNER_LABEL });
  for (const [key, value] of Object.entries(entries)) await Preferences.set({ key, value });
}

/**
 * The page is newer than many of the apps that show it: theirs up to 0.10 don't know our own code for "Mostly cloudy" and
 * would say "Mixed conditions". The apps' own code has the word where it reads the amount of cloud itself.
 */
export const forEveryApp = <T>(told: T): T => JSON.parse(JSON.stringify(told, (key, value: unknown) => (key === "code" && value === MOSTLY_CLOUDY ? CLOUDY : value))) as T;

export async function syncRunner(config: WatchConfig, itsWidget: WidgetSnapshot | null, itsForecast: StoredForecast | null = null) {
  const [widget, forecast] = [forEveryApp(itsWidget), forEveryApp(itsForecast)];
  const entries: Record<string, string> = { config: JSON.stringify(config) };
  // First, so a widget redrawn for the new snapshot finds its forecast too.
  if (forecast) entries[STORED_KEY] = JSON.stringify(forecast);
  if (widget) entries.widget = JSON.stringify(widget);
  const direct = writeShared(entries);
  const viaRunner = (await runner()).BackgroundRunner.dispatchEvent({ label: RUNNER_LABEL, event: "sync", details: { config, widget, forecast } });
  // Either path is enough; only fail when both do.
  const [a, b] = await Promise.allSettled([direct, viaRunner]);
  if (a.status === "rejected" && b.status === "rejected") throw a.reason;
}

export async function runnerPermission(request: boolean): Promise<string> {
  const { BackgroundRunner: r } = await runner();
  const status = request ? await r.requestPermissions({ apis: ["notifications"] }) : await r.checkPermissions();
  return (status as { notifications?: string }).notifications ?? "prompt";
}

/** Reads one value back from the runner's storage (diagnostics). */
export async function readShared(key: string): Promise<string | null> {
  const { Preferences } = await import("@capacitor/preferences");
  await Preferences.configure({ group: RUNNER_LABEL });
  return (await Preferences.get({ key })).value;
}
