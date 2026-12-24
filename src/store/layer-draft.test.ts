import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { translator } from "@/lib/i18n/core";

const t = translator("en");
const [local, session] = [new Map<string, string>(), new Map<string, string>()];
const storage = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
const load = async () => {
  vi.resetModules();
  const [d, p, l] = await Promise.all([import("./layer-draft"), import("./pro-store"), import("./layer-store")]);
  return { ...d, pro: () => p.useProStore.getState(), list: () => l.useLayerStore.getState().layers, layers: () => l.useLayerStore.getState() };
};
let s: Awaited<ReturnType<typeof load>>;
beforeEach(async () => {
  local.clear();
  session.clear();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", storage(local));
  vi.stubGlobal("sessionStorage", storage(session));
  s = await load();
});
afterAll(() => vi.unstubAllGlobals());

const MINE = 'layer "Mine"\n  color pink where rain > 50 dBZ\n';
const draft = () => s.pro().layerDraft;
/** What a panel shows. */
const on = (pane = "p1") => s.layerOn(s.pro().panes.find((p) => p.id === pane)!, draft(), s.list(), [{ id: "hail", name: "Hail finder", about: "", code: 'layer "Hail finder"' }]);

describe("a radar layer in a panel", () => {
  it("is a saved one, a ready-made one, or none", () => {
    const id = (s.layers().add(MINE) as { id: string }).id;
    expect(on()).toBeNull();
    s.showLayer("p1", id);
    expect(on()).toEqual({ id, code: MINE, name: "Mine", draft: false });
    s.showLayer("p1", "ready-hail");
    expect(on()?.name).toBe("Hail finder");
    // It was deleted, here or in another window: the panel has its product again, and the layer when it's back.
    s.showLayer("p1", id);
    const back = s.layers().remove(id);
    expect(on()).toBeNull();
    back();
    expect(on()?.id).toBe(id);
    s.showLayer("p1", null);
    expect(on()).toBeNull();
  });
  it("comes back from a save only when it can be one", async () => {
    const found: unknown[] = [];
    for (const layer of ["rl-abc123", "ready-hail", "ready-<b>", "rl-", 7, null, "javascript:x"]) {
      local.set("stormcentral:pro", JSON.stringify({ state: { panes: [{ id: "p1", product: "vel", layer }] }, version: 1 }));
      s = await load();
      const { product, layer: kept } = s.pro().panes[0]!;
      expect(product).toBe("vel");
      found.push(kept);
    }
    expect(found).toEqual(["rl-abc123", "ready-hail", undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("the layer that's being made", () => {
  it("shows as it is, and is kept when somebody says so", () => {
    s.newLayer("p1", t);
    expect(draft()).toMatchObject({ pane: "p1", on: true, shared: false, view: "sliders" });
    expect(on()).toMatchObject({ name: "My layer", draft: true });
    expect(s.list()).toEqual([]);
    s.change({ code: 'layer "My layer"\n  color pink where rain > ' });
    // The map keeps the last code that worked.
    expect(on()!.code).toContain("rain > 50 dBZ");
    s.change({ code: MINE, good: MINE });
    expect(s.saveDraft()).toEqual({ ok: true, id: draft()!.id });
    expect([s.list().map((l) => l.name), s.unsaved(draft())]).toEqual([["Mine"], false]);
    s.closeDraft();
    expect([draft(), on()?.name]).toEqual([null, "Mine"]);
  });
  it("gets a name that's free", () => {
    s.layers().add('layer "My layer"\n  color pink where true\n');
    s.newLayer("p1", t);
    expect(draft()!.code).toContain('layer "My layer 2"');
  });
  it("asks before changes are lost", () => {
    const id = (s.layers().add(MINE) as { id: string }).id;
    s.editLayer("p1", id, t);
    s.closeDraft();
    expect(draft()).toBeNull();
    s.editLayer("p1", id, t);
    s.change({ code: MINE.replace("50", "60") });
    s.editLayer("p1", "ready-hail", t);
    expect([draft()!.id, !!s.useLayerAsk.getState().next]).toEqual([id, true]);
    s.answer("stay");
    expect([draft()!.code.includes("60"), s.useLayerAsk.getState().next]).toEqual([true, null]);
    s.editLayer("p1", "ready-hail", t);
    s.answer("drop");
    // A ready-made one stays as it is: this is a copy, with a name of its own.
    expect(draft()).toMatchObject({ code: expect.stringContaining('layer "Hail finder 2"'), start: draft()!.code });
    expect([draft()!.id === id, s.list()[0]!.code]).toEqual([false, MINE]);
  });
  it("saves and goes on to what was asked for", () => {
    s.newLayer("p1", t);
    s.change({ code: MINE, good: MINE });
    s.closeDraft();
    s.saveDraft();
    s.answer("drop");
    expect([draft(), s.list().length, on()?.name]).toEqual([null, 1, "Mine"]);
  });
  it("from a link isn't kept by itself", () => {
    s.lookAt("p1", MINE);
    expect([on()?.name, draft()!.shared, s.list()]).toEqual(["Mine", true, []]);
    s.closeDraft();
    expect([draft(), on(), s.list()]).toEqual([null, null, []]);
    s.lookAt("p1", MINE);
    s.takeOver();
    expect(s.unsaved(draft())).toBe(true);
    s.saveDraft();
    expect(s.list()).toHaveLength(1);
  });
  it("can be taken off the map, and the panel can show something else", () => {
    const id = (s.layers().add(MINE) as { id: string }).id;
    s.editLayer("p1", id, t);
    s.showLayer("p1", null);
    expect([draft()!.on, on()]).toEqual([false, null]);
    s.showLayer("p1", id);
    expect([draft()!.on, on()?.draft]).toEqual([true, true]);
    s.showLayer("p1", "ready-hail");
    expect([draft()!.on, on()?.name]).toEqual([false, "Hail finder"]);
    // Nothing was changed in it: it doesn't stay open.
    s.tidyDraft();
    expect(draft()).toBeNull();
  });
  it("is still there after the page loads again, and nothing odd comes in that way", async () => {
    const stop = s.holdDraft();
    s.newLayer("p1", t);
    s.change({ code: MINE, view: "code" });
    const before = draft();
    stop();
    s = await load();
    s.holdDraft();
    expect(draft()).toEqual(before);
    s.answer("stay");
    for (const odd of ["{", "null", '{"id":1}', JSON.stringify({ ...before, code: "x".repeat(9000) })]) {
      session.set("stormcentral:layer-draft", odd);
      s = await load();
      s.holdDraft();
      expect(draft()).toBeNull();
    }
  });
});
