"use client";

import { Check, Copy, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLayerList } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import { colorsIn } from "@/lib/pro/layers/highlight";
import { readyId } from "@/lib/pro/layers/saved";
import { SAVE_WORDS } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { editLayer, newLayer, showLayer } from "@/store/layer-draft";
import { useLayerStore, type Saved } from "@/store/layer-store";
import { Button, IconButton } from "../../ui/button";
import { NOTE } from "./fields";
import { PanelPicker, type PaneChoice } from "./panel-picker";
import { ShareLayer } from "./share-layer";
import { Swatch } from "./swatch";

/** All layers: people's own, and the ready-made ones. Picking one shows it on the map. */
export function LayerList({ pane, panes, shown, onPane }: { pane: string; panes: PaneChoice[]; shown: string | null; onPane: (pane: string) => void }) {
  const t = useT();
  const { mine, ready } = useLayerList();
  const [sharing, setSharing] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; undo?: () => Saved } | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Back from a layer, whose buttons are gone: the keyboard goes on at the one that the map shows, else at the first button.
  useEffect(() => {
    if (document.activeElement === document.body) (box.current?.querySelector<HTMLElement>("[aria-pressed=true]") ?? box.current?.querySelector("button"))?.focus({ preventScroll: true });
  }, []);
  const undo = said?.undo;
  // The button that deleted it is gone: the way back gets the focus.
  useEffect(() => {
    if (undo) undoButton.current?.focus();
  }, [undo]);
  const tell = (r: Saved) => setSaid(r.ok ? null : { text: t(SAVE_WORDS[r.why]) });
  const row = (id: string, name: string, about: string, code: string, own: boolean) => {
    const on = shown === id;
    return (
      <li key={id}>
        <div className={cn("flex items-center gap-0.5 rounded-[var(--radius-control)] border pr-1", on ? "border-accent bg-accent/10" : "border-line")}>
          <button type="button" aria-pressed={on} onClick={() => showLayer(pane, on ? null : id)} className="min-w-0 flex-1 rounded-[var(--radius-control)] px-2.5 py-2 text-left hover:bg-surface-2 pointer-coarse:min-h-11">
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
              <span className="min-w-0 break-words">{name || t("Without a name")}</span>
              {on && <Check className="size-3.5 shrink-0 text-accent" aria-hidden />}
            </span>
            {about && <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-2">{about}</span>}
            <span aria-hidden className="mt-1.5 flex gap-1">
              {colorsIn(code).map((c) => (
                <Swatch key={c} color={c} className="h-1.5 w-4 rounded-[2px]" />
              ))}
            </span>
          </button>
          <IconButton size="sm" label={own ? t("Change {name}", { name }) : t("Change a copy of {name}", { name })} onClick={() => editLayer(pane, id, t)}>
            <Pencil className="size-3.5" aria-hidden />
          </IconButton>
          <IconButton size="sm" label={t("Share {name}", { name })} aria-expanded={sharing === id} onClick={() => setSharing(sharing === id ? null : id)}>
            <Link2 className="size-4" aria-hidden />
          </IconButton>
          {own && (
            <>
              <IconButton size="sm" label={t("Copy {name}", { name })} onClick={() => tell(useLayerStore.getState().copy(id))}>
                <Copy className="size-3.5" aria-hidden />
              </IconButton>
              <IconButton
                size="sm"
                variant="danger"
                label={t("Delete {name}", { name })}
                onClick={() => {
                  const back = useLayerStore.getState().remove(id);
                  setSharing(null);
                  setSaid({ text: t("{name} was deleted.", { name }), undo: back });
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </IconButton>
            </>
          )}
        </div>
        {sharing === id && (
          <div className="mt-1.5">
            <ShareLayer code={code} onClose={() => setSharing(null)} />
          </div>
        )}
      </li>
    );
  };
  return (
    <div ref={box} className="space-y-4 p-3">
      <div className="space-y-2.5">
        <p className="text-[12px] leading-snug text-ink-2">{t("A layer of your own colors the places on the radar that you're looking for. Start with a ready-made one, or from nothing.")}</p>
        <Button size="sm" variant="primary" onClick={() => newLayer(pane, t)}>
          <Plus className="size-4" aria-hidden />
          {t("New layer")}
        </Button>
        <PanelPicker panes={panes} value={pane} onChange={onPane} />
      </div>
      <div role="status" className="empty:hidden">
        {said && (
          <p className="flex items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-2.5 py-1.5 text-[12px] text-ink">
            <span className="min-w-0 flex-1 break-words">{said.text}</span>
            {said.undo && (
              <Button
                ref={undoButton}
                size="sm"
                variant="ghost"
                onClick={() => {
                  const r = said.undo!();
                  tell(r);
                }}
              >
                {t("Undo")}
              </Button>
            )}
          </p>
        )}
      </div>
      <section className="space-y-1.5">
        <h3 className="label">{t("Yours")}</h3>
        {mine.length ? <ul className="space-y-1.5">{mine.map((l) => row(l.id, l.name, "", l.code, true))}</ul> : <p className={NOTE}>{t("Nothing yet. The pencil next to a ready-made one makes you a copy to change.")}</p>}
      </section>
      <section className="space-y-1.5">
        <h3 className="label">{t("Ready-made")}</h3>
        <ul className="space-y-1.5">{ready.map((l) => row(readyId(l.id), l.name, l.about, l.code, false))}</ul>
      </section>
      <p className={NOTE}>{t("Layers are not warnings: they only color what the radar measured. Official warnings stay on top of them.")}</p>
    </div>
  );
}
