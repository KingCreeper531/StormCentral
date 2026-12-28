import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncedSettings } from "./settings";
import { disableSync, enableSync } from "./client";
import { syncOnFor } from "./on";
import { useSyncStatus } from "./status";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("document", { ...events, visibilityState: "visible" });
  vi.stubGlobal("window", events);
});

afterEach(async () => {
  disableSync();
  // Let a round started by the test settle before its fetch goes away.
  await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
});

describe("enableSync", () => {
  it("leaves sync off and rejects with the reason when the first sync fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ data: null, changedAt: 9 }, 409)));
    await expect(enableSync("u1", "device")).rejects.toThrow("Another device changed the settings just now");
    expect(syncOnFor("u1")).toBe(false);
    expect(useSyncStatus.getState().state).toBe("off");

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(enableSync("u1", "account")).rejects.toThrow("Failed to fetch");
    expect(syncOnFor("u1")).toBe(false);
  });

  it("turns sync on when it works", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "PUT" ? json({ changedAt: 5 }) : json({ data: null, changedAt: 0 }))));
    await enableSync("u1", "device");
    expect(syncOnFor("u1")).toBe(true);
    expect(useSyncStatus.getState().state).not.toBe("error");
  });
});

describe("two devices of one account", () => {
  /** The account, as /api/settings keeps it. */
  let account: { data: SyncedSettings | null; changedAt: number };
  /** Runs once, between a device's look at the account and what it sends. */
  let meanwhile: (() => void) | null;

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 12) });
    account = { data: null, changedAt: 0 };
    meanwhile = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== "PUT") return json(account);
        meanwhile?.();
        meanwhile = null;
        const sent = JSON.parse(init.body as string) as { data: SyncedSettings; changedAt: number; seen?: number };
        if (account.data && (sent.seen === undefined ? account.changedAt > sent.changedAt : account.changedAt !== sent.seen)) return json(account, 409);
        account = { data: sent.data, changedAt: Math.max(sent.changedAt, account.changedAt + 1) };
        return json({ changedAt: account.changedAt });
      }),
    );
  });
  afterEach(() => vi.useRealTimers());

  /** A device with storage and stores of its own; `hold` makes it the one at hand. */
  async function device() {
    const saved = new Map<string, string>();
    const hold = () => vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
    hold();
    vi.resetModules();
    const sync = await import("./client");
    const { useSyncStatus: status } = await import("./status");
    const { useAlertsStore: alerts } = await import("@/store/alerts-store");
    const { useAppStore: app } = await import("@/store/app-store");
    await Promise.all([alerts.persist.rehydrate(), app.persist.rehydrate()]);
    app.getState().setClock("12");
    alerts.getState().setSettings({ level: "warnings" });
    return {
      app,
      alerts,
      sync,
      status,
      saved,
      /** The change, and nothing sent yet. */
      change: (f: () => void) => (hold(), f()),
      /** Let what's waiting be sent, or look at the account. */
      settle: async () => {
        hold();
        await vi.advanceTimersByTimeAsync(2600);
        await sync.syncNow();
      },
    };
  }
  const off = (kind: string) => ({ categories: { [kind]: false } });

  async function pair() {
    const a = await device();
    await a.sync.enableSync("u1", "device");
    await a.settle();
    const b = await device();
    await b.sync.enableSync("u1", "account");
    await b.settle();
    return { a, b };
  }

  it("keeps what each of them changed", async () => {
    const { a, b } = await pair();
    a.change(() => a.alerts.getState().setSettings(off("heat")));
    a.change(() => a.alerts.getState().addPlace({ name: "Denver", lat: 39.74, lon: -104.99 }));
    vi.advanceTimersByTime(1000);
    b.change(() => b.alerts.getState().setSettings(off("wind")));
    b.change(() => b.alerts.getState().addPlace({ name: "Tulsa", lat: 36.15, lon: -95.99 }));
    for (const d of [a, b, a, b]) await d.settle();
    for (const d of [a, b]) {
      expect(d.alerts.getState().settings.categories).toMatchObject({ heat: false, wind: false });
      expect(d.alerts.getState().places.map((p) => p.name).sort()).toEqual(["Denver", "Tulsa"]);
    }
    expect(a.status.getState().state).toBe("synced");
    // And comes to rest.
    const at = account.changedAt;
    for (const d of [a, b]) await d.settle();
    expect(account.changedAt).toBe(at);
  });

  it("gives a setting both changed to the later change", async () => {
    const { a, b } = await pair();
    a.change(() => a.app.getState().setClock("24"));
    vi.advanceTimersByTime(1000);
    b.change(() => b.app.getState().setClock("auto"));
    for (const d of [b, a, b]) await d.settle();
    expect(a.app.getState().clock).toBe("auto");
    expect(b.app.getState().clock).toBe("auto");
  });

  it("joins with a change that lands while its own is on the way", async () => {
    const { a, b } = await pair();
    b.change(() => b.alerts.getState().setSettings(off("wind")));
    meanwhile = () => {
      const data = structuredClone(account.data!);
      (data.sections.alerts!.settings as Record<string, unknown>).categories = { flood: false };
      account = { data, changedAt: account.changedAt + 1 };
    };
    await b.settle();
    expect(meanwhile).toBeNull();
    expect(b.alerts.getState().settings.categories).toMatchObject({ wind: false, flood: false });
    await a.settle();
    expect(a.alerts.getState().settings.categories).toMatchObject({ wind: false, flood: false });
  });

  it("changes only what the other device did, not what another tab here has saved", async () => {
    const { a, b } = await pair();
    const culbertson = { lat: 40.23, lon: -100.84, name: "Culbertson, NE", source: "search" as const };
    a.change(() => a.app.getState().setLocation(culbertson));
    const mode = a.app.getState().mode;
    // Another tab of this browser: another place, another mode, other radar settings.
    const other = JSON.parse(a.saved.get("stormcentral:v1")!);
    other.state = { ...other.state, mode: "winter", location: { lat: 25.77, lon: -80.19, name: "Miami, FL", source: "search" }, radar: { ...other.state.radar, showLightning: !other.state.radar.showLightning } };
    a.saved.set("stormcentral:v1", JSON.stringify(other));
    const lightning = a.app.getState().radar.showLightning;
    b.change(() => b.app.getState().setRadar({ opacity: 0.35 }));
    await b.settle();
    await a.settle();
    expect(a.app.getState().radar.opacity).toBe(0.35);
    expect(a.app.getState().radar.showLightning).toBe(lightning);
    expect(a.app.getState().location.name).toBe("Culbertson, NE");
    expect(a.app.getState().mode).toBe(mode);
    // For the next visit it's all there.
    expect(JSON.parse(a.saved.get("stormcentral:v1")!).state).toMatchObject({ mode: "winter", location: { name: "Miami, FL" }, radar: { opacity: 0.35, showLightning: !lightning } });
    // Nor does the next change here put this tab's place back.
    a.change(() => a.app.getState().setClock("24"));
    expect(JSON.parse(a.saved.get("stormcentral:v1")!).state).toMatchObject({ clock: "24", location: { name: "Miami, FL" }, radar: { opacity: 0.35 } });
  });

  it("still goes by the later change when it doesn't know what both last held (a sync from before)", async () => {
    const { a, b } = await pair();
    a.saved.delete("stormcentral:sync-base:v1");
    b.change(() => b.alerts.getState().setSettings(off("wind")));
    await b.settle();
    a.change(() => a.alerts.getState().setSettings(off("heat")));
    await a.settle();
    expect(a.alerts.getState().settings.categories).toEqual({ heat: false });
    await b.settle();
    expect(b.alerts.getState().settings.categories).toEqual({ heat: false });
  });
});
