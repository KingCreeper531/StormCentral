import { beforeEach, describe, expect, it, vi } from "vitest";

const DENVER = { name: "Denver, CO", lat: 39.74, lon: -104.99 };
const RULE = { placeId: "current", metric: "temp", op: "below", value: 0, hours: 24, enabled: true } as const;

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.resetModules();
});
const load = async () => (await import("./alerts-store")).useAlertsStore;

describe("what notifications need", () => {
  it("switches on Notify me with any of the extras", async () => {
    const store = await load();
    for (const patch of [{ rain: { enabled: true, leadMin: 30 } }, { storms: { enabled: true } }, { activity: { enabled: true } }]) {
      store.setState({ settings: { enabled: false, level: "warnings", watchCurrent: true } });
      store.getState().setSettings(patch);
      expect(store.getState().settings).toMatchObject({ ...patch, enabled: true });
    }
    // And leaves the extras alone when it's switched off again: they wait for it.
    store.getState().setSettings({ enabled: false });
    expect(store.getState().settings).toMatchObject({ activity: { enabled: true }, enabled: false });
  });

  it("watches the selected location when there'd be nothing to watch, and only then", async () => {
    const store = await load();
    store.getState().setSettings({ watchCurrent: false });
    store.getState().setSettings({ enabled: true });
    expect(store.getState().settings.watchCurrent).toBe(true);
    // Switching it off afterwards is up to the person.
    store.getState().setSettings({ watchCurrent: false });
    expect(store.getState().settings.watchCurrent).toBe(false);
    store.getState().setSettings({ enabled: false });
    store.getState().addPlace(DENVER);
    store.getState().setSettings({ briefing: { enabled: true, time: "07:00" } });
    expect(store.getState().settings).toMatchObject({ enabled: true, watchCurrent: false });
  });

  it("switches on what a custom alert needs, when it's added or ticked on", async () => {
    const store = await load();
    store.getState().setSettings({ custom: false, watchCurrent: false });
    store.getState().addRule(RULE);
    expect(store.getState().settings).toMatchObject({ enabled: true, custom: true, watchCurrent: false });
    const { id } = store.getState().rules[0]!;
    store.getState().setSettings({ enabled: false });
    store.getState().updateRule(id, { enabled: false });
    expect(store.getState().settings.enabled).toBe(false);
    store.getState().updateRule(id, { enabled: true });
    expect(store.getState().settings.enabled).toBe(true);
  });
});
