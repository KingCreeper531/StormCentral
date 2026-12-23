"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "@/lib/i18n/use-t";
import { layersSupported } from "@/lib/pro/layers/client";
import type { LayerPicture, Note } from "@/lib/pro/layers/model";
import { readyMade } from "@/lib/pro/layers/ready-made";
import { layerOn, type ShownLayer } from "@/store/layer-draft";
import { useLayerStore } from "@/store/layer-store";
import { useProStore, type PaneConfig } from "@/store/pro-store";
import { frameAt, syncTime, type ProSync } from "@/lib/pro/sync";
import type { LayerLoop } from "./use-radar-layer";

const never = () => () => {};
/** Whether radar layers are offered here: full-detail radar is on, and the browser can run them. */
export const useLayersOffered = (volume: boolean) => useSyncExternalStore(never, layersSupported, () => false) && volume;

/** What people can pick: their own layers, and the ready-made ones in their language. */
export function useLayerList() {
  const t = useT();
  const mine = useLayerStore((s) => s.layers);
  const ready = useMemo(() => readyMade(t), [t]);
  return { mine, ready };
}

/** Which of these panels show a radar layer now, and which one; the others show their product. */
export function useShownLayers(panes: readonly PaneConfig[], volume: boolean): ReadonlyMap<string, ShownLayer> {
  const offered = useLayersOffered(volume);
  // Only what the map shows of it: typing in the code doesn't draw the workspace again.
  const draft = useProStore(useShallow(({ layerDraft: d }) => (d ? { id: d.id, pane: d.pane, on: d.on, good: d.good } : null)));
  const { mine, ready } = useLayerList();
  return useMemo(() => {
    const shown = new Map<string, ShownLayer>();
    if (offered) {
      for (const p of panes) {
        const l = layerOn(p, draft, mine, ready);
        if (l) shown.set(p.id, l);
      }
    }
    return shown;
  }, [offered, panes, draft, mine, ready]);
}

/** The layer's picture on screen, by the loop clock. Null without one. */
function pictureNow(loop: LayerLoop | null | undefined, sync: ProSync): LayerPicture | null {
  if (!loop?.frames.length) return null;
  const i = frameAt(loop.frames.map((f) => f.time), syncTime(sync.getState()));
  return loop.pictures.get(loop.frames[i]?.id ?? "")?.picture ?? null;
}

/**
 * Something about the picture on screen, as text: it draws again only when
 * that changes, not with every step of the loop.
 */
function usePictureText(loop: LayerLoop | null | undefined, sync: ProSync, text: (p: LayerPicture) => string): string {
  const subscribe = useCallback((f: () => void) => sync.subscribe((s, prev) => (s.index !== prev.index || s.timeline !== prev.timeline) && f()), [sync]);
  const get = () => {
    const p = pictureNow(loop, sync);
    return p ? text(p) : "";
  };
  return useSyncExternalStore(subscribe, get, () => "");
}

const notesText = (p: LayerPicture) => [p.untold > 0 ? "untold" : "", ...p.notes].join("|");
/** What the legend says about the picture on screen besides its colors. */
export function useLayerNotes(loop: LayerLoop | null | undefined, sync: ProSync): { untold: boolean; notes: Note[] } {
  const text = usePictureText(loop, sync, notesText);
  return useMemo(() => {
    const [untold, ...notes] = text.split("|");
    return { untold: untold === "untold", notes: notes as Note[] };
  }, [text]);
}

const gatesText = (p: LayerPicture) => p.gates.join(" ");
/** How many spots each rule colors in the picture on screen; null without one. */
export function useLayerCounts(loop: LayerLoop | null | undefined, sync: ProSync): number[] | null {
  const text = usePictureText(loop, sync, gatesText);
  return useMemo(() => (text ? text.split(" ").map(Number) : null), [text]);
}
