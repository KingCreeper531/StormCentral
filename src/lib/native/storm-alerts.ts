"use client";

/**
 * Native Android notifications (android/.../StormAlertsPlugin.java and
 * AlertsWorker.java): warnings, lightning, nearby reports and the morning
 * briefing are checked by WorkManager every 15 minutes and posted by Android
 * itself, so they arrive with the app closed. Apps installed before 0.4.3
 * don't have the plugin; callers check {@link nativeAlertsAvailable} and fall
 * back to the background runner.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { TrialEntry } from "./push-trial";

export interface NativeAlertsStatus {
  allowed: boolean;
  batteryUnrestricted: boolean;
  lastRun: number | null;
  /** What it came to: JSON of codes and numbers (./last-check). Since December 2026. */
  lastCheck?: string | null;
  /** The same as an English sentence, from an app before that. */
  lastResult: string | null;
  /** Checks this build runs natively (0.4.5+); missing means warnings, lightning, spotter and briefing. */
  features?: string[];
  /** Warnings that our server wakes the phone for (PushRegistration.java). Only in trial builds. */
  push?: NativePush;
  /** The alarm for tornado warnings (NightAlarm.java). Only in trial builds. */
  night?: NativeNight;
}

/** What keeps the alarm from ringing, being heard or coming in time, going by the phone's settings (NightCheck.java). */
export type NightProblem = "unused" | "notifications" | "channel" | "channelLow" | "silence" | "noAlarms" | "noAlarmsLater" | "quiet" | "volume" | "volumeLow" | "saver" | "restricted" | "battery" | "screen" | "offline" | "data";

export interface NativeNight {
  on: boolean;
  problems: NightProblem[];
  /** "old": before Android 8, which can't have it. "samsung": puts unused apps to sleep by lists of its own. */
  phone?: "old" | "samsung" | "";
  /** The last test: when it was asked for, and when it rang. */
  test?: { at: number; rang?: number };
}

export interface NativePush {
  on: boolean;
  /** "paused": notifications are off. "waiting": our server doesn't know this phone as it is now yet. */
  state: "noGoogle" | "off" | "paused" | "waiting" | "ready";
  /** Who it waits for. "off": our server isn't sending. */
  problem?: "google" | "server" | "off" | "phone";
  /** Switched off, and our server hasn't confirmed yet that it has forgotten this phone. */
  leaving: boolean;
  /** Messages that weren't encrypted for this phone, or damaged. */
  unreadable: number;
  /** The last message: when it came and how long it took, in ms. */
  last?: { at: number; took: number };
  /** The last test message: when it was sent, and how long it took once it's here. */
  test?: { at: number; took?: number };
  /** `missed`: warnings that never came. `tests`: those asked for. `pause`: the longest time between two regular checks, in ms. */
  trial: { follow: boolean; places: number; missed: number; tests: number; pause: number; log: TrialEntry[] };
}

/** "again": our server didn't know the phone, which now registers anew. "limit": too many tests in an hour. */
export type PushTestResult = "sent" | "again" | "limit" | "off" | "failed";

interface StormAlertsPlugin {
  sync(): Promise<void>;
  test(): Promise<{ shown: boolean }>;
  status(): Promise<NativeAlertsStatus>;
  openNotificationSettings(): Promise<void>;
  requestBatteryExemption(): Promise<void>;
  /** The next three only do something in builds whose status has `push`. */
  pushSwitch(options: { on: boolean }): Promise<void>;
  pushTest(options: { later: boolean }): Promise<{ result: PushTestResult }>;
  pushTrial(options: { follow?: boolean; startOver?: boolean }): Promise<void>;
  /** The next three only do something in builds whose status has `night`. */
  nightSwitch(options: { on: boolean }): Promise<void>;
  /** Rings in ten seconds. */
  nightTest(): Promise<void>;
  /** Opens the page of Android's settings for a problem. */
  nightSettings(options: { problem: NightProblem }): Promise<void>;
}

const StormAlerts = registerPlugin<StormAlertsPlugin>("StormAlerts");

/** True in Android builds that carry the native notifications plugin. */
export const nativeAlertsAvailable = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("StormAlerts");

export const nativeAlerts = StormAlerts;
