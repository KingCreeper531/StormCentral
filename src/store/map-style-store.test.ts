import { beforeEach, describe, expect, it, vi } from "vitest";

// The store saves to the browser's storage: a small stand-in here.
const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});
const { useMapStyleStore } = await import("./map-style-store");
const { BUILTIN_PRESETS, encodeStyle, matchingPreset } = await import("@/lib/map/preset-list");
const { DEFAULT_MAP_STYLE } = await import("@/lib/map/style");
const { applySettings, collect } = await import("@/lib/sync/settings");

const KEY = "stormcentral:map-style:v1";
const store = () => useMapStyleStore.getState();
/** Opens the app with this saved. */
async function openWith(state: object) {
  saved.set(KEY, JSON.stringify({ state, version: 1 }));
  await useMapStyleStore.persist.rehydrate();
}

describe("3D terrain and its shading", () => {
  beforeEach(() => {
    saved.clear();
    store().reset();
  });

  it("turns the shading on with it, and gives the flat map back as it was", () => {
    store().setStyle({ terrain3d: true });
    expect(store().style).toEqual({ ...DEFAULT_MAP_STYLE, terrain3d: true, hillshade: 0.5 });
    store().setStyle({ terrain3d: false });
    expect(store().style).toEqual(DEFAULT_MAP_STYLE);
  });

  it("keeps the strength the person chose, before or since", () => {
    store().setStyle({ hillshade: 0.2 });
    store().setStyle({ terrain3d: true });
    expect(store().style.hillshade).toBe(0.2);
    store().setStyle({ terrain3d: false });
    expect(store().style.hillshade).toBe(0.2);
    store().reset();
    store().setStyle({ terrain3d: true });
    store().setStyle({ hillshade: 0.8 });
    store().setStyle({ terrain3d: false });
    expect(store().style.hillshade).toBe(0.8);
  });

  it("still gives it back after the app was closed in between", async () => {
    store().setStyle({ terrain3d: true });
    await useMapStyleStore.persist.rehydrate();
    store().setStyle({ terrain3d: false });
    expect(store().style.hillshade).toBe(0);
  });

  it("shades a style saved with 3D on and no shading", async () => {
    await openWith({ style: { ...DEFAULT_MAP_STYLE, terrain3d: true, hillshade: 0 }, presets: [{ id: "mp-1", name: "Mine", style: { terrain3d: true } }] });
    expect(store().style).toMatchObject({ terrain3d: true, hillshade: 0.5 });
    expect(store().presets[0]!.style).toMatchObject({ terrain3d: true, hillshade: 0.5 });
    store().setStyle({ terrain3d: false });
    expect(store().style).toEqual(DEFAULT_MAP_STYLE);
  });

  it("does the same for a shared code, and for the account's settings from another device", async () => {
    const code = btoa(JSON.stringify({ v: 1, n: "Old", s: { terrain3d: true } })).replace(/=+$/, "");
    expect(store().importCode(code)!.preset.style).toMatchObject({ terrain3d: true, hillshade: 0.5 });
    expect(store().style.hillshade).toBe(0.5);

    store().reset();
    applySettings({ ...collect(() => null), sections: { mapStyle: { style: { terrain3d: true, hillshade: 0 }, presets: [] } } }, (k) => saved.get(k) ?? null, (k, v) => void saved.set(k, v));
    await useMapStyleStore.persist.rehydrate();
    expect(store().style).toMatchObject({ terrain3d: true, hillshade: 0.5 });
  });

  it("gives the flat map back on whichever of two synced devices turns 3D off", async () => {
    const get = (k: string) => saved.get(k) ?? null;
    /** What one device holds, on the other. */
    const sync = async () => {
      const account = collect(get);
      saved.clear();
      store().reset();
      saved.clear();
      applySettings(account, get, (k, v) => void saved.set(k, v));
      await useMapStyleStore.persist.rehydrate();
    };
    store().setStyle({ terrain3d: true });
    await sync();
    expect(store().style).toMatchObject({ terrain3d: true, hillshade: 0.5 });
    store().setStyle({ terrain3d: false });
    expect(store().style).toEqual(DEFAULT_MAP_STYLE);
    // Off again where it was turned on, with nothing left borrowed.
    await sync();
    expect(store()).toMatchObject({ style: DEFAULT_MAP_STYLE, lent: {} });
    // A strength somebody chose stays, wherever they chose it.
    store().setStyle({ terrain3d: true });
    await sync();
    store().setStyle({ hillshade: 0.8 });
    await sync();
    store().setStyle({ terrain3d: false });
    expect(store().style.hillshade).toBe(0.8);
  });

  it("keeps the built-in presets as they are, and a code brings the same style back", () => {
    for (const p of BUILTIN_PRESETS) {
      store().apply(p.style);
      expect(matchingPreset(store().style, BUILTIN_PRESETS)?.id).toBe(p.id);
      store().reset();
      store().importCode(encodeStyle(p.name, p.style));
      expect(store().style).toEqual(p.style);
      store().reset();
    }
  });

  it("leaves the living map as it is, whatever look is chosen", () => {
    store().reset();
    expect(store().style.living).toBe(false);
    store().setStyle({ living: true });
    for (const p of BUILTIN_PRESETS) store().apply(p.style);
    expect(store().style.living).toBe(true);
    store().importCode(encodeStyle("Theirs", DEFAULT_MAP_STYLE));
    expect(store().style.living).toBe(true);
    store().reset();
    // Somebody else's code doesn't turn it on either.
    store().importCode(encodeStyle("Theirs", { ...DEFAULT_MAP_STYLE, living: true, hillshade: 0.4 }));
    expect(store().style).toMatchObject({ living: false, hillshade: 0.4 });
    store().reset();
  });
});
