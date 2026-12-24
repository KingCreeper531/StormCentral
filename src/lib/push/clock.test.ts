/** The service worker and the page as they are, on a device whose clock is wrong: what has ended goes, and nothing else. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setClock } from "../feeds/true-time";
import type { Kept, PushConfig } from "./store";

const MINUTE = 60_000;
const NOW = Date.parse("2026-05-20T21:00:00Z");
const kept: Partial<Kept> = {};
vi.mock("./store", () => ({
  pushStore: { get: async (k: keyof Kept) => structuredClone(kept[k]), set: async (k: keyof Kept, v: unknown) => void Object.assign(kept, { [k]: v }) },
  inTurn: (work: () => Promise<unknown>) => work(),
}));

const CONFIG: PushConfig = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [{ id: "home", name: "Home", lat: 35.22, lon: -97.44 }], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" };
type Shown = { title: string; data: { tag: string; ends?: number }; close(): void };
let screen: Shown[];
/** What our server's clock says; null when it can't be reached. */
let server: number | null;

const registration = {
  getNotifications: async () => [...screen],
  showNotification: async (title: string, { data }: { data: Shown["data"] }) => void put(title, data),
  pushManager: { getSubscription: async () => null },
};
function put(title: string, data: Shown["data"]) {
  const made: Shown = { title, data, close: () => void (screen = screen.filter((s) => s !== made)) };
  screen.push(made);
}

beforeEach(() => {
  for (const k of Object.keys(kept)) delete kept[k as keyof Kept];
  Object.assign(kept, { config: CONFIG, state: { on: true, token: "t" } });
  screen = [];
  put("goes on", { tag: "a", ends: NOW + 45 * MINUTE });
  put("has ended", { tag: "b", ends: NOW - 10 * MINUTE });
  put("says no end", { tag: "c" });
  vi.stubGlobal("fetch", async () => (server === null ? Promise.reject(new Error("offline")) : new Response("{}", { headers: { date: new Date(server).toUTCString() } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
  setClock(0, false);
});

const titles = () => screen.map((s) => s.title);
const FAST = [-60, -2, 0, 2, 4, 60, 600];

describe("the service worker", () => {
  async function push(json: object) {
    const heard: Record<string, (e: unknown) => void> = {};
    vi.stubGlobal("self", { addEventListener: (type: string, f: (e: unknown) => void) => void (heard[type] = f), registration });
    await import("./worker");
    let done: Promise<unknown> = Promise.resolve();
    heard.push!({ data: { text: () => JSON.stringify(json) }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  const warning = { v: 1, t: "warn", k: "2026.KOUN.TO.W.0051", i: "x", e: "Tornado Warning", s: NOW / 1000, x: NOW / 1000 + 1800, d: 0, f: 0, h: "", at: NOW, g: [[35, -98, 36, -98, 36, -97, 35, -97, 35, -98]] };

  it.each(FAST.flatMap((minutes) => [[minutes, true], [minutes, false]] as const))("%s minutes fast, with our server: %s", async (minutes, connected) => {
    server = connected ? NOW : null;
    vi.useFakeTimers({ toFake: ["Date"], now: NOW + minutes * MINUTE });
    await push(warning);
    expect(titles()).toEqual(["goes on", "says no end", "Tornado Warning: Home"]);
  });

  it("closes nothing when it isn't known what time it is", async () => {
    server = null;
    vi.useFakeTimers({ toFake: ["Date"], now: NOW + 600 * MINUTE });
    await push({ v: 9 });
    expect(titles().slice(0, 3)).toEqual(["goes on", "has ended", "says no end"]);
  });
});

describe("the page", () => {
  it.each(FAST)("%s minutes fast", async (minutes) => {
    server = null;
    const { stayRegistered } = await import("./web-push");
    const { setClock: set } = await import("../feeds/true-time");
    vi.stubGlobal("window", { Notification: { permission: "default" }, addEventListener: () => {}, dispatchEvent: () => true });
    vi.stubGlobal("Notification", { permission: "default" });
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(registration) } });
    vi.useFakeTimers({ toFake: ["Date"], now: NOW + minutes * MINUTE });
    // Nobody has told the page the time yet.
    set(0, false);
    await stayRegistered(CONFIG);
    expect(titles()).toHaveLength(3);
    set(-minutes * MINUTE, true);
    await stayRegistered(CONFIG);
    expect(titles()).toContain("goes on");
    if (minutes >= 0) expect(titles()).not.toContain("has ended");
  });
});
