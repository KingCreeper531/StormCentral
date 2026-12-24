import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanLayers, nextName, renamed } from "@/lib/pro/layers/saved";
import { LIMITS } from "@/lib/pro/layers/model";

const KEY = "stormcentral:radar-layers:v1";
const saved = new Map<string, string>();
let full = false;
let page = new EventTarget();
const code = (name: string, more = "") => `layer "${name}"\n  color pink where rain > 50 dBZ\n${more}`;

const load = async () => {
  vi.resetModules();
  return (await import("./layer-store")).useLayerStore;
};
beforeEach(() => {
  saved.clear();
  full = false;
  page = new EventTarget();
  vi.stubGlobal("window", page);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error("QuotaExceededError");
      saved.set(k, v);
    },
    removeItem: (k: string) => void saved.delete(k),
  });
});
afterAll(() => vi.unstubAllGlobals());
const names = (s: { layers: { name: string }[] }) => s.layers.map((l) => l.name);

describe("the layers someone keeps", () => {
  it("are kept, changed, copied, deleted and brought back", async () => {
    const store = await load();
    const { add, save, copy, remove } = store.getState();
    const a = add(code("Hail"));
    const b = add(code("Wind"));
    if (!a.ok || !b.ok) throw new Error("not kept");
    expect(names(store.getState())).toEqual(["Hail", "Wind"]);
    save(a.id, code("Big hail"));
    copy(a.id);
    copy(a.id);
    expect(names(store.getState())).toEqual(["Big hail", "Big hail 3", "Big hail 2", "Wind"]);
    expect(store.getState().layers[1]!.code).toBe(code("Big hail 3"));
    const back = remove(a.id);
    expect(names(store.getState())).toEqual(["Big hail 3", "Big hail 2", "Wind"]);
    expect(back()).toEqual({ ok: true, id: a.id });
    expect(back()).toEqual({ ok: true, id: a.id });
    expect(names(store.getState())).toEqual(["Big hail", "Big hail 3", "Big hail 2", "Wind"]);
    // And they're there the next time.
    expect(names((await load()).getState())).toEqual(["Big hail", "Big hail 3", "Big hail 2", "Wind"]);
  });
  it("keep their name while the code is being fixed", async () => {
    const store = await load();
    const a = store.getState().add(code("Hail"));
    if (a.ok) store.getState().save(a.id, "layer Hail\ncolor");
    expect(store.getState().layers).toMatchObject([{ name: "Hail", code: "layer Hail\ncolor" }]);
  });
  it("say why one can't be kept", async () => {
    const { getState } = await load();
    expect(getState().add(code("Long", `# ${"x".repeat(LIMITS.code)}`))).toEqual({ ok: false, why: "long" });
    full = true;
    expect(getState().add(code("Hail"))).toEqual({ ok: false, why: "storage" });
    expect(getState().layers).toEqual([]);
    full = false;
    for (let i = 0; i < 13; i++) expect(getState().add(code(`Big ${i}`, `# ${"x".repeat(LIMITS.code - 100)}`)).ok).toBe(true);
    expect(getState().add(code("One more", `# ${"x".repeat(LIMITS.code - 100)}`))).toEqual({ ok: false, why: "all" });
    for (let i = 0; i < 7; i++) expect(getState().add(code(`Small ${i}`)).ok).toBe(true);
    expect(getState().add(code("One too many"))).toEqual({ ok: false, why: "many" });
    expect(JSON.stringify(getState().layers).length).toBeLessThan(45_000);
  });
  it("hear of what another window does", async () => {
    const store = await load();
    store.getState().add(code("Hail"));
    saved.set(KEY, JSON.stringify({ state: { layers: [{ id: "rl-other1", name: "Wind", code: code("Wind") }] }, version: 1 }));
    page.dispatchEvent(Object.assign(new Event("storage"), { key: KEY }));
    await Promise.resolve();
    expect(names(store.getState())).toEqual(["Wind"]);
  });
});

describe("old and damaged saves", () => {
  it.each([
    ["nonsense", "{oops"],
    ["nothing", "null"],
    ["another shape", '{"state":[1,2],"version":1}'],
    ["no list", '{"state":{"layers":{"a":1}},"version":1}'],
  ])("%s: starts empty, and works", async (_, text) => {
    saved.set(KEY, text);
    const store = await load();
    expect(store.getState().layers).toEqual([]);
    expect(store.getState().add(code("Hail")).ok).toBe(true);
  });
  it.each([0, 2, 7])("a save of version %i is read too", async (version) => {
    saved.set(KEY, JSON.stringify({ state: { layers: [{ id: "rl-abcd", name: "Hail", code: code("Hail") }], more: 1 }, version }));
    expect(names((await load()).getState())).toEqual(["Hail"]);
  });
  it("leave out what isn't a layer, and keep what is", () => {
    const good = { id: "rl-abcd", name: "Hail", code: code("Hail") };
    const got = cleanLayers([null, 5, "x", [], {}, { id: "rl-1", code: 5 }, { code: " " }, { code: "x".repeat(LIMITS.code + 1) }, good, { ...good, name: "Twice" }, { id: "../../x", name: { a: 1 }, code: "what is this" }, { __proto__: { code: code("Hidden") } }]);
    expect(got.map((l) => [l.name, l.code.slice(0, 12)])).toEqual([["Hail", 'layer "Hail"'], ["Hail", 'layer "Hail"'], ["", "what is this"], ["Hidden", 'layer "Hidde']]);
    expect(got[0]!.id).toBe("rl-abcd");
    expect(new Set(got.map((l) => l.id)).size).toBe(4);
    for (const l of got) expect(l.id).toMatch(/^rl-[a-z0-9]+$/);
  });
  it("don't bring back a name that would pass for a warning", () => {
    expect(cleanLayers([{ id: "rl-abcd", name: "Tornado Warning", code: "layer" }, { id: "rl-abce", name: "x", code: code("Tornado Warning") }]).map((l) => l.name)).toEqual(["", "x"]);
  });
  it("stay within the limits", () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ id: `rl-a${i}bc`, name: "x", code: code(`L ${i}`) }));
    expect(cleanLayers(many)).toHaveLength(LIMITS.layers);
  });
});

describe("a layer's name", () => {
  it("changes in its code", () => {
    expect(renamed('# "a"\n  layer  "Hail" # "b"\ncolor pink "c"', 'My "big"\nhail')).toBe('# "a"\n  layer  "My big hail" # "b"\ncolor pink "c"');
    expect(renamed("no name", "x")).toBe("no name");
  });
  it("is numbered for a copy", () => {
    expect(nextName("Hail", ["Hail"])).toBe("Hail 2");
    expect(nextName("Hail 2", ["Hail", "Hail 2", "Hail 3"])).toBe("Hail 4");
    expect(nextName("x".repeat(40), []).length).toBeLessThanOrEqual(40);
  });
});
