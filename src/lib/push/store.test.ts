/** A warning never waits for the storage that web push needs: not where that was never switched on, and not for long where it was. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showWebNotification } from "../alerting/notify-web";
import { inTurn, isOn, ON_KEY, pushStore } from "./store";
import { toldHere } from "./told-here";

let opened: number;
let shown: string[];
/** What asking for the database leads to: an answer that never comes, or an error at once. */
let storage: "silent" | "failing";
const kv = { kvGet: () => null, kvSet: () => {} };

beforeEach(() => {
  [opened, shown] = [0, []];
  class Notification {
    static permission = "granted";
    constructor(title: string) {
      shown.push(title);
    }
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
const warn = () => toldHere(kv, () => showWebNotification({ id: 1, title: "Tornado Warning: Home", body: "", kind: "warning" }));

describe.each(["silent", "failing"] as const)("storage that is %s", (kind) => {
  beforeEach(() => void (storage = kind));

  it("isn't asked where it was never switched on", async () => {
    switchedOn(false);
    expect(await warn()).toBe(true);
    expect([shown, opened]).toEqual([["Tornado Warning: Home"], 0]);
  });

  it("holds a warning up for seconds at most where it was", async () => {
    vi.useFakeTimers();
    switchedOn(true);
    const done = warn();
    await vi.advanceTimersByTimeAsync(4500);
    expect(await done).toBe(true);
    expect(shown).toEqual(["Tornado Warning: Home"]);
  });

  it("is given up on, and asked anew the next time", async () => {
    vi.useFakeTimers();
    for (const n of [1, 2]) {
      const asked = pushStore.get("told").then(() => "an answer", () => "none");
      await vi.advanceTimersByTimeAsync(2000);
      expect([await asked, opened]).toEqual(["none", n]);
    }
  });
});

it("that goes silent while a warning is being told doesn't stop it", async () => {
  vi.useFakeTimers();
  switchedOn(true);
  storage = "silent";
  let asked = 0;
  // It says that it's on, and nothing after that.
  const store = { ...pushStore, get: (key: never) => (asked++ ? pushStore.get(key) : Promise.resolve({ on: true, token: "t" })) } as unknown as typeof pushStore;
  let told = 0;
  const done = toldHere(kv, async () => ++told, store);
  await vi.advanceTimersByTimeAsync(2100);
  expect(told).toBe(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await done).toBe(1);
  expect(await isOn({ ...store, get: async () => ({ on: false }) } as unknown as typeof pushStore)).toBe(false);
  expect(await inTurn(async () => "free")).toBe("free");
});
