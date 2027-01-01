import { beforeEach, describe, expect, it, vi } from "vitest";
import { FEATURED_PLUGINS } from "@/lib/addons/featured";
import { LOOK_KEY } from "@/lib/addons/look-key";
import { parseAddon, type PluginAddon, type ThemeAddon } from "@/lib/addons/manifest";
import { MAX_SETTINGS_CHARS } from "@/lib/sync/settings";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
const { ADDONS_STORAGE_KEY, MAX_ADDONS, MAX_THEMES_CHARS, selectActiveTheme, updateBundled, useAddonsStore } = await import("./addons-store");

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

describe("themes", () => {
  const theme = (name: string, css = "", file: object = {}) => parseAddon({ type: "theme", name, colors: { ink: "#111111" }, ...(css && { css }), ...file }, { id: `own:${name}`, homepage: null }) as ThemeAddon;
  beforeEach(() => {
    kept.clear();
    useAddonsStore.setState({ plugins: [], themes: [], activeTheme: null, trial: null });
  });

  it("never grow so big together that saved places and alerts couldn't travel with them", () => {
    const big = "h1 { color: red; }".padEnd(30 * 1024, " ") + "h2 { color: red; }";
    store().install(theme("one", big));
    expect(() => store().install(theme("two", big))).toThrow(/too big together/);
    expect([store().themes.length, store().activeTheme]).toEqual([1, "own:one"]);
    // The same theme again takes its own place, and a plain one always fits.
    store().install(theme("one", big));
    for (let i = 0; i < 25; i++) store().install(theme(`plain ${i}`));
    expect(store().themes).toHaveLength(MAX_ADDONS);
    expect(MAX_THEMES_CHARS + MAX_ADDONS * 2048).toBeLessThan(MAX_SETTINGS_CHARS * 0.75);
  });

  it("that are only tried come first, and are never saved", () => {
    store().install(theme("kept"));
    store().setTrial(theme("tried"));
    expect(selectActiveTheme(store())!.name).toBe("tried");
    expect(kept.get(ADDONS_STORAGE_KEY)).not.toContain("tried");
    store().setActiveTheme("own:kept");
    expect([store().trial, selectActiveTheme(store())!.name]).toEqual([null, "kept"]);
  });

  it("keep their gradients ready for the next first paint, and take them along when they go", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", { adoptedStyleSheets: [], documentElement: { dataset: {} } });
    vi.resetModules();
    const fresh = (await import("./addons-store")).useAddonsStore;
    fresh.setState({ hydrated: true });
    fresh.getState().install(theme("glass", "", { base: "light", page: { fill: { stops: ["#ffffff", "#eeeeee"] } } }));
    expect(JSON.parse(kept.get(LOOK_KEY)!)["own:glass"].light).toEqual({ parts: "page", vars: { "--t-page": expect.stringMatching(/^linear-gradient/) } });
    fresh.getState().setActiveTheme(null);
    expect(kept.has(LOOK_KEY)).toBe(false);
    await vi.waitFor(() => expect(window.stormcentral?.theme?.version).toBe(1), 3000);
  });

  it('go off with "?theme=off" in the address', async () => {
    kept.set(ADDONS_STORAGE_KEY, JSON.stringify({ version: 1, state: { themes: [theme("loud")], activeTheme: "own:loud", plugins: [] } }));
    await useAddonsStore.persist.rehydrate();
    expect(store().activeTheme).toBe("own:loud");
    vi.stubGlobal("location", { search: "?mode=daily&theme=off" });
    await useAddonsStore.persist.rehydrate();
    expect([store().activeTheme, store().themes.length]).toEqual([null, 1]);
    vi.stubGlobal("location", { search: "" });
  });
});
