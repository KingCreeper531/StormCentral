import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NativeNight, NightProblem } from "@/lib/native/storm-alerts";
import { DEFAULT_ALERT_SETTINGS } from "@/store/alerts-store";
import { NightAlarm } from "./night-alarm";

const none = () => {};
const night: NativeNight = { on: true, problems: [] };
const html = (props: Partial<Parameters<typeof NightAlarm>[0]> = {}) =>
  renderToString(createElement(NightAlarm, { night, fast: false, settings: { ...DEFAULT_ALERT_SETTINGS, enabled: true }, places: ["Home", "Cabin"], here: "Moore", onNotify: none, onSettings: none, onSave: none, refresh: none, ...props }));
const page = (props: Parameters<typeof html>[0] = {}) =>
  html(props)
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
    expect(page()).toContain("Nothing in the way right now.");
    const text = page({
      night: { on: true, problems: ["silence", "volume", "battery", "something new" as never] },
      settings: { ...DEFAULT_ALERT_SETTINGS, enabled: false, categories: { tornado: false } },
      places: [],
    });
    expect(text).toContain("In the way right now: 6");
    for (const says of ["Notify me is off, so nothing is checked. Turn on Notify me", "It rings only for saved places, not for one you just look at, and none is saved. Save Moore", "Switched off under Notify me about, so the alarm doesn't ring for it: Tornado. Turn on", "Do Not Disturb is on and silences everything, alarms too. Do Not Disturb settings", "The alarm volume is all the way down. Sound settings", "Allow background activity"])
      expect(text).toContain(says);
    expect(text).not.toContain("Nothing in the way");
  });

  it("names the places it rings for, which aren't the one that's only selected", () => {
    expect(page()).toContain("Rings for: Home, Cabin");
    expect(page({ places: [] })).not.toContain("Rings for");
    expect(page({ night: { on: false, problems: [] } })).not.toContain("Rings for");
  });

  it("marks what keeps it from ringing, and battery optimization too when only the regular checks are left", () => {
    const red = (problem: NightProblem, fast: boolean) => /<li><p class="text-nogo">/.test(html({ night: { on: true, problems: [problem] }, fast }));
    expect([red("unused", true), red("offline", true), red("battery", false), red("battery", true), red("screen", false)]).toEqual([true, true, true, false, false]);
  });

  it("isn't offered before Android 8, and has a word for Samsung's lists", () => {
    const old = html({ night: { on: false, problems: [], phone: "old" } });
    expect(old).toContain("This alarm needs Android 8 or newer.");
    expect(old).not.toMatch(/<button|role="switch"/);
    expect(page({ night: { on: true, problems: [], phone: "samsung" } })).toContain("the apps that never sleep");
    expect(page()).not.toContain("Samsung");
  });

  it("reads out short lines, without buttons and without the running number", () => {
    const at = Date.now();
    const all = html({ night: { on: true, problems: ["silence", "battery"], test: { at } } });
    const spoken = [...all.matchAll(/<(p|div)[^>]*role="status"[^>]*>(.*?)<\/\1>/g)].map((m) => m[2]!.replace(/<!-- -->/g, ""));
    expect(spoken).toEqual(["In the way right now: 2", "", "It rings in 10 seconds. Lock the phone now."]);
    expect(all).toMatch(/<p[^>]*aria-hidden="true"[^>]*>It rings in \d+ s\. Lock the phone now\.<\/p>/);
  });
});
