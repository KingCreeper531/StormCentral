/** A warning never waits for the storage that web push needs: not where that was never switched on, and not for long where it was. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showWebNotification } from "../alerting/notify-web";
import { inTurn, isOn, ON_KEY, pushStore } from "./store";
import { toldHere } from "./told-here";

let run = 0;
let opened: number;
let shown: string[];
/** What asking for the database leads to: an answer that never comes, or an error at once. */
let storage: "silent" | "failing";
const kv = { now: Date.now, kvGet: () => null, kvSet: () => {} };

beforeEach(() => {
  // Each long after the last: what that found out about the storage is forgotten.
  vi.useFakeTimers({ now: Date.now() });
  vi.advanceTimersByTime(60_000 * ++run);
  [opened, shown] = [0, []];
  class Notification {
    static permission = "granted";
    constructor(title: string) {
      shown.push(title);
    }
    close() {}
  }
  vi.stubGlobal("window", { Notification });
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => undefined } });
  vi.stubGlobal("indexedDB", {
    open: () => {
      opened++;
      if (storage === "failing") throw new Error("no storage");
      return {};
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const switchedOn = (on: boolean) => vi.stubGlobal("localStorage", { getItem: (key: string) => (on && key === ON_KEY ? "1" : null) });
const WARNING = { id: 1, title: "Tornado Warning: Home", body: "", kind: "warning" } as const;
const warn = () => toldHere(kv, () => showWebNotification(WARNING));

describe.each(["silent", "failing"] as const)("storage that is %s", (kind) => {
  beforeEach(() => void (storage = kind));

  it("isn't asked where it was never switched on", async () => {
    switchedOn(false);
    expect(await warn()).toBe(true);
    expect([shown, opened]).toEqual([["Tornado Warning: Home"], 0]);
  });

  it("holds a warning up for two seconds at most where it was", async () => {
    switchedOn(true);
    const done = warn();
    await vi.advanceTimersByTimeAsync(2000);
    expect(shown).toEqual(["Tornado Warning: Home"]);
    expect(await done).toBe(true);
  });

  it("is given up on, and asked anew after a while", async () => {
    for (const n of [1, 2]) {
      const asked = pushStore.get("told").then(() => "an answer", () => "none");
      await vi.advanceTimersByTimeAsync(2000);
      expect([await asked, opened]).toEqual(["none", n]);
      await vi.advanceTimersByTimeAsync(10_000);
    }
  });
});

it("that goes silent while a warning is being told doesn't stop it", async () => {
  switchedOn(true);
  storage = "silent";
  let asked = 0;
  // It takes its time to say that it's on, and says nothing after that.
  const yes = new Promise((r) => setTimeout(() => r({ on: true, token: "t" }), 1500));
  const store = { ...pushStore, get: (key: never) => (asked++ ? pushStore.get(key) : yes) } as unknown as typeof pushStore;
  const done = toldHere(kv, () => showWebNotification(WARNING), store);
  await vi.advanceTimersByTimeAsync(2000);
  expect(shown).toEqual(["Tornado Warning: Home"]);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await done).toBe(true);
  expect(await isOn({ ...store, get: async () => ({ on: false }) } as unknown as typeof pushStore)).toBe(false);
  expect(await inTurn(async () => "free")).toBe("free");
});

it("goes on without its turn when the service worker keeps it", async () => {
  switchedOn(true);
  const request = (_: string, { signal }: { signal: AbortSignal }) => new Promise((_ok, no) => signal.addEventListener("abort", () => no(signal.reason as Error)));
  vi.stubGlobal("navigator", { locks: { request }, serviceWorker: { getRegistration: async () => undefined } });
  const kept = { get: async () => ({ on: true, token: "t" }), set: async () => {} } as unknown as typeof pushStore;
  void toldHere(kv, () => showWebNotification(WARNING), kept);
  await vi.advanceTimersByTimeAsync(2000);
  expect(shown).toEqual(["Tornado Warning: Home"]);
});

it("shows it through the service worker where that can, once", async () => {
  switchedOn(true);
  storage = "silent";
  const showNotification = vi.fn(async () => {});
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ showNotification }) } });
  void warn();
  await vi.advanceTimersByTimeAsync(2000);
  expect([showNotification.mock.calls.length, shown]).toEqual([1, []]);
});
