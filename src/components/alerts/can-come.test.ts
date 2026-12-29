/** Every state of "are warnings on here?": the sign, the line on Daily and the settings' sentence never promise one that can't come. */
import { environmentManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ALERT_CATEGORIES, type AlertSettings, type SavedPlace } from "@/lib/alerting/types";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { lacksOf } from "./can-come";
import { OnSign } from "./on-sign";
import { useNotifySwitch, type Permission } from "./use-permission";
import { useWarned } from "./use-warned";
import { WarnLine } from "./warn-line";

const device = vi.hoisted(() => ({ perm: "granted" as string, native: false, state: null as object | null }));
vi.mock("./use-permission", async (whole) => ({ ...(await whole<object>()), usePermission: () => ({ native: device.native, perm: device.perm, request: async () => device.perm }) }));
vi.mock("@/lib/push/web-push", async (whole) => ({ ...(await whole<object>()), useWebPush: (pick: (s: object) => unknown) => pick({ state: device.state }) }));
vi.mock("@/hooks/use-this-device", () => ({ useThisDevice: () => "open" }));

const town = (name: string, lat: number, lon: number, country = "US") => ({ name, lat, lon, country, source: "search" as const });
const [MIAMI, DALLAS, BERLIN, PROVIDENIYA] = [town("Miami, FL", 25.77, -80.19), town("Dallas, TX", 32.78, -96.8), town("Berlin", 52.52, 13.4, "DE"), town("Provideniya", 64.42, -173.23, "RU")];
const save = (p: ReturnType<typeof town>): SavedPlace => ({ id: p.name, name: p.name, lat: p.lat, lon: p.lon, country: p.country });
const stores = [useAlertsStore, useAppStore, useMyPlaceStore].map((s) => ({ state: s.getInitialState() as object, was: { ...s.getInitialState() } }));
const NO_KIND = Object.fromEntries(ALERT_CATEGORIES.map((c) => [c.id, false])) as AlertSettings["categories"];
let client: QueryClient;

beforeEach(() => {
  environmentManager.setIsServer(() => false);
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0, languages: ["en-US"], onLine: true });
  vi.stubGlobal("localStorage", { getItem: () => null });
  client = new QueryClient();
  // What the weather service answers for a place on the other side of the Bering Strait.
  client.setQueryData(["not-covered", "64.420,-173.230"], true);
  Object.assign(device, { perm: "granted", native: false, state: null });
});
afterEach(() => {
  for (const { state, was } of stores) Object.assign(state, was);
  environmentManager.setIsServer(() => true);
  vi.unstubAllGlobals();
});

interface State {
  shown?: ReturnType<typeof town>;
  home?: Omit<ReturnType<typeof town>, "source"> & { source: "search" | "gps" };
  saved?: ReturnType<typeof town>[];
  settings?: Partial<AlertSettings>;
}
function page({ shown = DALLAS, home, saved = [], settings = {} }: State) {
  Object.assign(useAppStore.getInitialState(), { location: shown });
  Object.assign(useMyPlaceStore.getInitialState(), { home: home && { ...home, at: 1 }, follow: false });
  Object.assign(useAlertsStore.getInitialState(), { hydrated: true, rules: [], places: saved.map(save), settings: { ...useAlertsStore.getInitialState().settings, enabled: true, watchCurrent: !!home, categories: undefined, ...settings } });
  const words = (Part: ComponentType) => renderToString(createElement(QueryClientProvider, { client }, createElement(Part))).replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
  let sentence: string | null = null;
  words(() => ((sentence = useWarned().text), null));
  return { sign: words(OnSign), line: words(WarnLine), sentence };
}

it("on, allowed, another town on the screen: what there was before", () => {
  const p = page({ home: MIAMI });
  expect(p.sentence).toBe("Warnings come for Miami, FL wherever you look.");
  expect(p.line).toMatch(/^Warnings come for Miami, FL wherever you look\. Warn me here too/);
  expect(page({ home: DALLAS }).sign).toContain("Notifications are on");
});

it.each([["default", "Waiting for you to allow notifications"], ["denied", "Notifications are blocked"], ["unsupported", "Notifications are blocked"]])("1. on, but notifications are %s: nothing is promised", (perm, says) => {
  device.perm = perm;
  const p = page({ home: MIAMI });
  expect(p.sentence).toBe(says);
  expect(page({ home: DALLAS }).sign).toBe("");
  // Where the browser can still be asked, the button asks.
  if (perm === "default") expect(p.line).toMatch(/^Get warnings for Dallas, TX on this computer .*Turn on/);
  else expect(p.line).toBe("");
  // Nor for no place at all.
  expect(page({ settings: { watchCurrent: false } }).line).not.toContain("not for any place");
});

it("2. \"We'll notify you\" only where something does it while the app is closed", () => {
  expect(page({ home: DALLAS }).sign).not.toContain("notify you");
  device.state = { registered: "x" };
  expect(page({ home: DALLAS }).sign).toContain("We'll notify you");
  device.state = { registered: "x", problem: "server" };
  expect(page({ home: DALLAS }).sign).not.toContain("notify you");
  Object.assign(device, { state: null, native: true });
  expect(page({ home: DALLAS }).sign).toContain("We'll notify you");
});

it("3. only a place abroad is saved, where none come: on, but not for any place", () => {
  const p = page({ saved: [BERLIN] });
  expect(p.line).toMatch(/^Notifications are on, but not for any place\. So no warnings are sent\. Get warnings for Dallas, TX/);
  expect(p.sentence).toBeNull();
});

it("4. a place that the weather service doesn't warn for has no offer and no sign, and isn't named", () => {
  expect(page({ shown: PROVIDENIYA, home: MIAMI }).line).toBe("");
  expect(page({ shown: PROVIDENIYA, saved: [PROVIDENIYA] })).toMatchObject({ sign: "", line: "" });
  expect(page({ home: MIAMI, saved: [PROVIDENIYA] }).sentence).toBe("Warnings come for Miami, FL wherever you look.");
  expect(page({ saved: [PROVIDENIYA] }).line).toContain("not for any place");
  expect(page({ home: PROVIDENIYA }).sentence).toMatch(/^No warnings come for Provideniya: the National Weather Service/);
});

it("6. every kind of warning switched off: no sign, no offer, and it's said", () => {
  const settings = { categories: NO_KIND };
  const p = page({ home: MIAMI, settings });
  expect([p.sentence, p.line]).toEqual(["You won't be notified of any warning: every kind is switched off.", ""]);
  expect(page({ home: DALLAS, settings }).sign).toBe("");
  // One kind is enough.
  expect(lacksOf({ enabled: true, categories: { ...NO_KIND, flood: true } }, "granted")).toBeNull();
});

it("says what is missing, the first thing first", () => {
  const all: [boolean, Permission, string | null][] = [[false, "denied", "off"], [true, "unknown", "unknown"], [true, "default", "permission"], [true, "denied", "blocked"], [true, "unsupported", "blocked"], [true, "granted", null]];
  for (const [enabled, perm, lacks] of all) expect(lacksOf({ enabled }, perm), perm).toBe(lacks);
});

it("on a trip abroad with the phone's own place: the town on the screen is added, and doesn't take that place", () => {
  const trip = { ...BERLIN, name: "My location", source: "gps" as const };
  for (const settings of [{}, { watchCurrent: false }]) {
    const { line } = page({ shown: MIAMI, home: trip, settings });
    expect(line).toMatch(/^Notifications are on, but not for any place\. Warn me here too/);
    expect(line).not.toContain("Get warnings for");
  }
  // One that was chosen abroad may be changed for this one.
  expect(page({ shown: MIAMI, home: BERLIN }).line).toContain("Get warnings for Miami, FL");
});

it("with a place that goes along and ten saved, \"Turn on\" promises nothing for the town on the screen", () => {
  device.perm = "default";
  const home = { ...MIAMI, name: "My location", source: "gps" as const };
  const ten = Array.from({ length: 10 }, (_, i) => town(`Town ${i}`, 33 + i, -90));
  const { line } = page({ home, saved: ten });
  expect(line).toMatch(/^Warnings on this device .*Turn on/);
  expect(line).not.toContain("Dallas");
  // With room, or where it's one of the ten, it's offered by its name.
  expect(page({ home, saved: ten.slice(1) }).line).toMatch(/^Get warnings for Dallas, TX/);
  expect(page({ home, saved: [DALLAS, ...ten.slice(1)] }).line).toMatch(/^Get warnings for Dallas, TX/);
});

it("in the Android app nothing is offered that the phone won't ask about any more, nor said before it has answered", () => {
  device.native = true;
  for (const perm of ["denied", "unknown"]) {
    device.perm = perm;
    expect(page({ home: MIAMI }).line, perm).toBe("");
    expect(page({ settings: { enabled: false } }).line, perm).toBe("");
  }
  device.perm = "default";
  expect(page({ home: MIAMI }).line).toMatch(/Turn on/);
});

it("a refusal switches off only what that press switched on", async () => {
  let press!: (on: boolean) => Promise<boolean>;
  const Part = () => ((press = useNotifySwitch({ perm: "default", request: async () => "denied" }).setEnabled), null);
  renderToString(createElement(Part));
  const on = () => useAlertsStore.getState().settings.enabled;
  const put = (enabled: boolean) => useAlertsStore.setState((s) => ({ settings: { ...s.settings, enabled } }));
  put(false);
  expect([await press(true), on()]).toEqual([false, false]);
  put(true);
  expect([await press(true), on()]).toEqual([false, true]);
  put(false);
});
