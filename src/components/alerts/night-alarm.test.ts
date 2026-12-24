import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NativeNight } from "@/lib/native/storm-alerts";
import { DEFAULT_ALERT_SETTINGS } from "@/store/alerts-store";
import { NightAlarm } from "./night-alarm";

const none = () => {};
const night: NativeNight = { on: true, problems: [] };
const page = (props: Partial<Parameters<typeof NightAlarm>[0]> = {}) =>
  renderToString(createElement(NightAlarm, { night, fast: false, settings: { ...DEFAULT_ALERT_SETTINGS, enabled: true }, unwatched: false, here: "Moore", onNotify: none, onSettings: none, onSave: none, refresh: none, ...props }))
    .replace(/<!-- -->|<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("the alarm for tornado warnings in the settings", () => {
  it("says how far to trust it, switched on or off", () => {
    for (const on of [true, false]) {
      const text = page({ night: { on, problems: [] } });
      expect(text).toContain("The alarm can come late or not at all.");
      expect(text).toContain("Without fast warnings, Android checks only about every 15 minutes");
      expect(text).toContain("Keep Wireless Emergency Alerts on");
      expect(text).toContain("A weather radio with an alarm is the safest way to be woken.");
      expect(text.includes("Try it now")).toBe(on);
    }
    expect(page({ fast: true })).toContain("but not always");
  });

  it("names what's in the way, the phone's and the app's own, with a button for each", () => {
    expect(page()).toContain("This phone's settings let it ring.");
    const text = page({
      night: { on: true, problems: ["silence", "volume", "battery", "something new" as never] },
      settings: { ...DEFAULT_ALERT_SETTINGS, enabled: false, categories: { tornado: false } },
      unwatched: true,
    });
    for (const says of ["Notify me is off, so nothing is checked. Turn on Notify me", "No place is being watched now. Save Moore", "Switched off under Notify me about, so the alarm doesn't ring for it: Tornado. Turn on", "Do Not Disturb is on and silences everything, alarms too. Do Not Disturb settings", "The alarm volume is all the way down. Sound settings", "Allow background activity"])
      expect(text).toContain(says);
    expect(text).not.toContain("let it ring");
  });
});
