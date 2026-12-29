import { expect, it } from "vitest";
import { isHeld } from "@/lib/keep-view";
import { holdBegun } from "./pro-held";
import { useProStore, type LayerDraft } from "./pro-store";

it("a warning drawn by hand and a changed layer hold the page until they're done", () => {
  const { setWarnDraft, resetWarnDraft, setLayerDraft } = useProStore.getState();
  holdBegun();
  holdBegun();
  setWarnDraft({ minutes: 30 });
  expect(isHeld()).toBe(false);
  setWarnDraft({ polygon: [[-97, 35], [-96, 35], [-96, 36], [-97, 35]] });
  expect(isHeld()).toBe(true);
  const layer: LayerDraft = { pane: "p1", on: true, id: "x", code: "b", start: "a", good: "b", shared: false, view: "sliders" };
  setLayerDraft(layer);
  resetWarnDraft();
  expect(isHeld()).toBe(true);
  setLayerDraft({ ...layer, start: "b" });
  expect(isHeld()).toBe(false);
  setWarnDraft({ notes: "Trees down" });
  expect(isHeld()).toBe(true);
  resetWarnDraft();
  expect(isHeld()).toBe(false);
});
