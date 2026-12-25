import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { setTimePrefs } from "@/lib/clock";
import { translator, type Lang } from "@/lib/i18n/core";
import { DesktopTimeBar, PhoneTimeBar } from "./time-bar";

const at = Date.parse("2026-12-24T05:42:00Z");
const loop = { frames: [{ id: "a", time: at - 360_000, tileUrl: "", maxzoom: 7 }, { id: "b", time: at, tileUrl: "", maxzoom: 7 }], index: 1, ready: [true, true], buffered: 2, liveCount: 2, playing: false, gap: null } as unknown as RadarLoop;
const page = vi.hoisted(() => ({ lang: "en" }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop }), useLoopMaybe: () => ({ loop }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  setTimePrefs({ clock: "auto" });
});

it("the time bar names the device's zone until the place's is known, never the time alone", () => {
  // St. John's looked up on a device in London: 5:42 there is 2:12 at the place.
  vi.stubEnv("TZ", "UTC");
  setTimePrefs({ clock: "12" });
  const props = { speed: 1 as const, onSpeed: () => {}, now: at + 60_000, archived: false };
  const phone = (timeZone: string | null) => renderToString(createElement(PhoneTimeBar, { ...props, timeZone, scale: null, tools: { key: null, menu: null }, more: false, onMore: () => {} })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const wide = (timeZone: string | null) => renderToString(createElement(DesktopTimeBar, { ...props, timeZone, columnWidth: null })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  for (const bar of [phone, wide]) {
    expect(bar(null)).toMatch(/5:42 AM UTC/);
    expect(bar("America/St_Johns")).toMatch(/2:12 AM NST/);
  }
});

it("says beside a phone's time how old the scans are once the last one is over an hour old, in both languages, not while looking back", () => {
  vi.stubEnv("TZ", "UTC");
  setTimePrefs({ clock: "12" });
  const bar = (min: number, archived = false) => renderToString(createElement(PhoneTimeBar, { speed: 1, onSpeed: () => {}, now: at + min * 60_000, archived, timeZone: "UTC", scale: null, tools: { key: null, menu: null }, more: false, onMore: () => {} })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  expect(bar(180)).toMatch(/5:42 AM 3 hr\.? ago/);
  expect(bar(50)).not.toMatch(/ago/);
  expect(bar(180, true)).not.toMatch(/ago/);
  page.lang = "es";
  expect(bar(180)).toMatch(/hace 3 h/);
  page.lang = "en";
});

it("never cuts what a frame is beside its time on a large screen: a forecast and our estimate aren't measured", () => {
  const html = (more: object) => {
    const frames = [{ ...loop.frames[0]! }, { ...loop.frames[1]!, forecast: true, ...more }];
    const was = loop.frames;
    Object.assign(loop, { frames });
    const out = renderToString(createElement(DesktopTimeBar, { speed: 1, onSpeed: () => {}, now: at - 60_000, archived: false, timeZone: "UTC", columnWidth: null }));
    Object.assign(loop, { frames: was });
    return out;
  };
  for (const [words, more] of [["forecast, HRRR", {}], ["our estimate", { nowcast: true }]] as const) {
    const around = [...html(more).matchAll(new RegExp(`<span class="([^"]*)">${words}</span>`, "g"))].map((m) => m[1]!);
    expect(around).toHaveLength(2);
    for (const c of around) expect(c).not.toMatch(/truncate|nowrap|overflow/);
    expect(around[0]).toMatch(/^block /);
  }
});
