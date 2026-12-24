/**
 * What's done with the radar layer that's being made, changed or looked at
 * (`layerDraft` in the Pro store, so that panels in other windows show it
 * too): opened from the list or a link, saved, or put away. Nothing is lost
 * without a question: opening another one, or closing, waits in `useLayerAsk`
 * while there are changes that aren't saved.
 */
import { create } from "zustand";
import type { LayerLoop } from "@/hooks/use-radar-layer";
import type { Translator } from "@/lib/i18n/core";
import { codeOf } from "@/lib/pro/layers/code";
import { LIMITS } from "@/lib/pro/layers/model";
import { readyMade, type ReadyMade } from "@/lib/pro/layers/ready-made";
import { newLayerId, nextName, readyId, renamed, type SavedLayer } from "@/lib/pro/layers/saved";
import { nameIn } from "@/lib/pro/layers/text";
import { useLayerStore, type Saved } from "./layer-store";
import { useProStore, type LayerDraft, type PaneConfig } from "./pro-store";

/** What comes after the changes are saved or thrown away: another layer, or none. */
export const useLayerAsk = create<{ next: { draft: LayerDraft | null } | null }>()(() => ({ next: null }));

/** What a panel says about the draft it shows, for the side panel: its pictures, and what went wrong. Per window. */
export const useLayerSeen = create<{ id: string; loop: LayerLoop | null }>()(() => ({ id: "", loop: null }));

export interface ShownLayer {
  id: string;
  code: string;
  name: string;
  /** It's being made, changed or looked at. */
  draft: boolean;
}

/**
 * The layer that a panel shows: the draft if it's on there, else the one it's
 * set to while that's still in the list. Null: it shows its product.
 */
export function layerOn(pane: Pick<PaneConfig, "id" | "layer">, draft: Pick<LayerDraft, "id" | "pane" | "on" | "good"> | null, mine: readonly SavedLayer[], ready: readonly ReadyMade[]): ShownLayer | null {
  if (draft?.pane === pane.id && draft.on) return { id: draft.id, code: draft.good, name: nameIn(draft.good), draft: true };
  if (!pane.layer) return null;
  const kept = mine.find((l) => l.id === pane.layer);
  if (kept) return { id: kept.id, code: kept.code, name: kept.name, draft: false };
  const made = ready.find((l) => readyId(l.id) === pane.layer);
  return made ? { id: pane.layer, code: made.code, name: made.name, draft: false } : null;
}

const pro = () => useProStore.getState();
const draftNow = () => pro().layerDraft;

export const unsaved = (d: LayerDraft | null) => !!d && !d.shared && d.code !== d.start;
export const isKept = (id: string) => useLayerStore.getState().layers.some((l) => l.id === id);

/** Changes the draft; `on` and `pane` too. */
export function change(patch: Partial<Omit<LayerDraft, "id">>) {
  const d = draftNow();
  if (d) pro().setLayerDraft({ ...d, ...patch });
}

function next(draft: LayerDraft | null) {
  if (unsaved(draftNow())) return useLayerAsk.setState({ next: { draft } });
  useLayerAsk.setState({ next: null });
  pro().setLayerDraft(draft);
}

const draftOf = (pane: string, id: string, code: string, rest?: Partial<LayerDraft>): LayerDraft => ({ pane, on: true, id, code, start: code, good: code, shared: false, view: "sliders", ...rest });

const names = () => useLayerStore.getState().layers.map((l) => l.name);

/** A layer from nothing: a name and one color, so that there's a picture from the start. */
export function newLayer(pane: string, t: Translator) {
  const name = t("My layer").slice(0, LIMITS.name);
  const code = codeOf({ name: names().includes(name) ? nextName(name, names()) : name, note: "", rules: [{ color: "pink", label: "", note: "", all: [{ read: "rain", how: "now", op: ">", value: 50, unit: "dBZ" }] }] });
  next(draftOf(pane, newLayerId(), code));
}

/** Opens a saved layer, or a copy of a ready-made one. */
export function editLayer(pane: string, id: string, t: Translator) {
  const d = draftNow();
  // It's open already.
  if (d?.id === id) return pro().setLayerDraft({ ...d, pane, on: true });
  const kept = useLayerStore.getState().layers.find((l) => l.id === id);
  if (kept) {
    pro().setPane(pane, { layer: id });
    return next(draftOf(pane, id, kept.code));
  }
  const ready = readyMade(t).find((l) => readyId(l.id) === id);
  if (ready) next(draftOf(pane, newLayerId(), renamed(ready.code, nextName(ready.name, names()))));
}

/** Shows a layer that a link brought. It isn't kept until somebody says so. */
export function lookAt(pane: string, code: string) {
  next(draftOf(pane, newLayerId(), code, { shared: true }));
}

/** From looking at a shared one to changing it: from here on it's somebody's work, so closing asks. */
export const takeOver = () => change({ shared: false, start: "" });

/** Keeps the draft in the list, and on its panel. */
export function saveDraft(): Saved {
  const d = draftNow();
  if (!d) return { ok: false, why: "storage" };
  const r = useLayerStore.getState().save(d.id, d.code);
  if (!r.ok) return r;
  if (d.on) pro().setPane(d.pane, { layer: d.id });
  pro().setLayerDraft({ ...d, start: d.code, shared: false });
  return r;
}

/** Puts the draft away; asks first when there are changes. */
export const closeDraft = () => next(null);
/** The answer to that question: throw the changes away and go on, or stay. */
export function answer(how: "drop" | "stay") {
  const { next: n } = useLayerAsk.getState();
  useLayerAsk.setState({ next: null });
  if (n && how === "drop") pro().setLayerDraft(n.draft);
}

/** Shows a layer in a panel; null: the product it's set to. */
export function showLayer(pane: string, id: string | null) {
  const d = draftNow();
  if (d?.pane === pane && (d.on || d.id === id)) change({ on: d.id === id });
  if (d?.id !== id || isKept(d.id)) pro().setPane(pane, { layer: id });
}

/** A draft that nobody changed isn't kept for later: its panel shows the saved one anyway. */
export function tidyDraft() {
  const d = draftNow();
  if (d && !d.shared && !unsaved(d) && isKept(d.id)) pro().setLayerDraft(null);
}

/** The name to show for a draft: the one in its code, else that of what's saved. */
export const draftName = (d: LayerDraft) => nameIn(d.code) || nameIn(d.good) || (useLayerStore.getState().layers.find((l) => l.id === d.id)?.name ?? "");

// ── Loading the page again ──────────────────────────────────────────────────

const KEY = "stormcentral:layer-draft";

function read(): LayerDraft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<LayerDraft> | null;
    if (!d || typeof d !== "object" || typeof d.id !== "string" || typeof d.pane !== "string" || typeof d.code !== "string" || d.code.length > LIMITS.code * 2) return null;
    const text = (x: unknown) => (typeof x === "string" ? x : "");
    return { pane: d.pane, on: d.on === true, id: d.id, code: d.code, start: text(d.start), good: text(d.good), shared: d.shared === true, view: d.view === "code" ? "code" : "sliders" };
  } catch {
    return null;
  }
}

/** Keeps the draft for this window, so that loading the page again doesn't lose it. Gives back what stops it. */
export function holdDraft(): () => void {
  if (!draftNow()) {
    const d = read();
    if (d) pro().setLayerDraft(d);
  }
  return useProStore.subscribe((s, prev) => {
    if (s.layerDraft === prev.layerDraft) return;
    try {
      if (s.layerDraft) sessionStorage.setItem(KEY, JSON.stringify(s.layerDraft));
      else sessionStorage.removeItem(KEY);
    } catch {
      /* no storage: it lasts as long as the page */
    }
  });
}
