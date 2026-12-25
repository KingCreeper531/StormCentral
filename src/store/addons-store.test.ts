import { beforeEach, describe, expect, it, vi } from "vitest";
import { FEATURED_PLUGINS } from "@/lib/addons/featured";
import { parseAddon, type PluginAddon } from "@/lib/addons/manifest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
const { ADDONS_STORAGE_KEY, updateBundled, useAddonsStore } = await import("./addons-store");

const boundaries = FEATURED_PLUGINS.find((p) => p.name === "Map boundaries")!;
const store = () => useAddonsStore.getState();
const mine = () => store().plugins[0]!;

describe("a plugin's Show on maps", () => {
  beforeEach(() => {
    kept.clear();
    useAddonsStore.setState({ plugins: [], themes: [], activeTheme: null });
    store().install(boundaries);
  });

  it("goes off with the last thing it shows", () => {
    expect(mine()).toMatchObject({ enabled: true, hidden: ["states"] });
    store().setLayerVisible(boundaries.id, "counties", false);
    expect(mine().enabled).toBe(false);
  });

  it("brings back what the plugin shows at first when nothing is chosen", () => {
    store().setLayerVisible(boundaries.id, "counties", false);
    store().setPlugin(boundaries.id, { enabled: true });
    expect(mine()).toMatchObject({ enabled: true, hidden: ["states"] });
  });

  it("comes on again with the next thing chosen: the counties off, then the states instead", () => {
    store().setLayerVisible(boundaries.id, "counties", false);
    store().setLayerVisible(boundaries.id, "states", true);
    expect(mine()).toMatchObject({ enabled: true, hidden: ["counties"] });
  });

  it("keeps the person's own choice when there is one", () => {
    store().setLayerVisible(boundaries.id, "states", true);
    store().setLayerVisible(boundaries.id, "counties", false);
    store().setPlugin(boundaries.id, { enabled: false });
    store().setPlugin(boundaries.id, { enabled: true });
    expect(mine()).toMatchObject({ enabled: true, hidden: ["counties"], opacity: 1 });
  });

  it("comes on strong enough to see, and an opacity set while it's on is left alone", () => {
    store().setPlugin(boundaries.id, { opacity: 0.1 });
    expect(mine().opacity).toBe(0.1);
    store().setPlugin(boundaries.id, { enabled: false });
    store().setPlugin(boundaries.id, { enabled: true });
    expect(mine().opacity).toBe(0.3);
  });

  it("is off for someone who had saved it on with nothing chosen", async () => {
    kept.set(ADDONS_STORAGE_KEY, JSON.stringify({ version: 1, state: { themes: [], activeTheme: null, plugins: [{ ...mine(), enabled: true, hidden: ["counties", "states"] }] } }));
    await useAddonsStore.persist.rehydrate();
    expect(mine().enabled).toBe(false);
  });

  it("gets the newer version the app has, once the page is there, and keeps what was chosen", async () => {
    const old = { ...mine(), version: "0.0.1", enabled: true, opacity: 0.5, hidden: ["counties"], layers: mine().layers.map((l) => ({ ...l, name: "Old" })) };
    kept.set(ADDONS_STORAGE_KEY, JSON.stringify({ version: 1, state: { themes: [], activeTheme: null, plugins: [old] } }));
    await useAddonsStore.persist.rehydrate();
    expect(mine().layers[0]!.name).toBe("Old");
    await updateBundled();
    expect(mine()).toMatchObject({ version: boundaries.version, enabled: true, opacity: 0.5, hidden: ["counties"], layers: boundaries.layers });
  });

  it("shows something of a plugin whose author hides everything at first", () => {
    const shy = parseAddon({ type: "plugin", name: "Shy", layers: [{ type: "geojson", id: "a", name: "A", url: "https://x.example/a.json", visible: false }] }, { id: "shy", homepage: null }) as PluginAddon;
    store().install(shy);
    expect(store().plugins.at(-1)).toMatchObject({ enabled: true, hidden: [] });
  });
});

it("gives whoever has one of our own plugins its newest version after the start, with what they chose kept", async () => {
  const old = { ...boundaries, version: "1.0.0", layers: boundaries.layers.map((l) => ({ ...l, name: `old ${l.name}` })) };
  const other = { ...old, id: "https://raw.githubusercontent.com/someone/else/main/stormcentral.json" };
  useAddonsStore.setState({ plugins: [old, other].map((p) => ({ ...p, enabled: true, opacity: 0.5, hidden: ["counties"] })) });
  await updateBundled();
  expect(mine()).toMatchObject({ version: boundaries.version, layers: boundaries.layers, enabled: true, opacity: 0.5, hidden: ["counties"] });
  expect(store().plugins[1]).toMatchObject(other);
  // Nothing newer: nothing changes.
  const before = store().plugins;
  await updateBundled();
  expect(store().plugins).toBe(before);
});
