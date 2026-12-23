"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { SAVE_WORDS } from "@/lib/pro/layers/words";
import { answer, change, draftName, saveDraft, useLayerAsk } from "@/store/layer-draft";
import { useProStore, type LayerDraft } from "@/store/pro-store";
import { Button } from "../../ui/button";
import { LayerEditor } from "./layer-editor";
import { LayerList } from "./layer-list";
import type { PaneChoice } from "./panel-picker";
import { SharedLayer } from "./shared-layer";

/**
 * The side panel for people's own radar layers: the list, making or changing
 * one, or looking at one that a link brought. `shown`: the layer that each
 * panel of the map shows.
 */
export function LayersPanel({ pane, panes, shown, onPane }: { pane: string; panes: PaneChoice[]; shown: ReadonlyMap<string, { id: string }>; onPane: (pane: string) => void }) {
  const draft = useProStore((s) => s.layerDraft);
  const asking = useLayerAsk((s) => !!s.next);
  // Its panel left the workspace (another layout): the first one takes over.
  const lost = !!draft && !panes.some((p) => p.id === draft.pane);
  const first = panes[0]?.id;
  useEffect(() => {
    if (lost && first) change({ pane: first });
  }, [lost, first]);
  const at = panes.some((p) => p.id === pane) ? pane : (first ?? pane);
  return (
    <>
      {asking && draft && <Unsaved draft={draft} />}
      {!draft ? <LayerList pane={at} panes={panes} shown={shown.get(at)?.id ?? null} onPane={onPane} /> : draft.shared ? <SharedLayer key={draft.id} draft={draft} panes={panes} /> : <LayerEditor key={draft.id} draft={draft} panes={panes} />}
    </>
  );
}

/** Before something else takes the place of changes that aren't saved. */
function Unsaved({ draft }: { draft: LayerDraft }) {
  const t = useT();
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector("button")?.focus(), []);
  return (
    <div
      ref={box}
      role="alertdialog"
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        answer("stay");
      }}
      className="sticky top-0 z-20 space-y-2 border-b border-line bg-surface-2 p-3"
    >
      <p id={id} className="text-[13px] leading-snug font-medium break-words text-ink">
        {t("Keep the changes to {name}?", { name: draftName(draft) || t("this layer") })}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            const r = saveDraft();
            if (r.ok) answer("drop");
            else setProblem(t(SAVE_WORDS[r.why]));
          }}
        >
          {t("Save")}
        </Button>
        <Button size="sm" onClick={() => answer("drop")}>
          {t("Don't save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => answer("stay")}>
          {t("Go on changing it")}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-[12px] text-nogo">
          {problem}
        </p>
      )}
    </div>
  );
}
