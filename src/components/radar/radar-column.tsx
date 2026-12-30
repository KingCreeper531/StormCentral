"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { useHeight } from "@/hooks/use-height";
import { useT } from "@/lib/i18n/use-t";
import { alertRow, type Speaking, type WarningWords } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { AlertRow, CheckLine, OpeningLead, StormTracking } from "../opening";
import { PlaceHeader } from "../shell/place-header";
import { ColumnName } from "./column-name";
import { IconButton } from "../ui/button";
import { useLowColumn } from "./column-size";
import { DetailBox, DetailHeader, PanelTabs, TabBody, type PanelActions } from "./radar-panel";
import { SelectionDetail, type ActiveSelection, type Selection } from "./radar-selection";
import type { RadarData } from "./use-radar-data";
import type { PanelTab, PanelTabItem } from "./use-radar-tabs";
import { ReadingLine } from "./reading-line";

/** The warning's line at the top while its slab is scrolled away; the tabs stop under it. Taller with larger text. */
const LINE_H = 44;
/** With less than this left for a tab's list, choosing the tab brings it to the top. */
const LIST_MIN = 200;

/** Of two warnings from abroad both names come first: a phone held sideways shows little more. */
const NAMES_FIRST = "[&_[data-abroad-lead]]:flex [&_[data-abroad-lead]]:flex-col [&_[data-named]]:-order-2 [&_[data-holds]]:-order-1 [&_[data-holds]]:mb-1";

export interface RadarColumnProps {
  data: RadarData;
  opening: OpeningModel;
  /** The map draws the storms' arrows. */
  mapped: boolean;
  items: PanelTabItem[];
  tab: PanelTab;
  onTab: (v: PanelTab) => void;
  selection: Selection | null;
  /** What to show in the list's place (where details have no room beside the map). */
  detail: ActiveSelection | null;
  onBack: () => void;
  onHide: () => void;
  actions: PanelActions;
  width: string;
}

/** The warning that leads, in one line: what to do comes first here too. */
export const lineOf = (w: WarningWords, say: Speaking) => ({ ...alertRow(w.alert, say), name: w.action, until: `${w.name} ${w.until ?? ""}` });

/**
 * Desktop: the page's left column in the frame's colour. The place, what leads, the storms on their way and the tabs,
 * all in one box that scrolls; the tabs stay in view, and so does the warning, as one line, once its slab is gone.
 */
export function RadarColumn({ data: d, opening, mapped, items, tab, onTab, selection, detail, onBack, onHide, actions, width }: RadarColumnProps) {
  const t = useT();
  const low = useLowColumn();
  const box = useRef<HTMLDivElement>(null);
  const lead = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  const [lineRef, measured] = useHeight<HTMLDivElement>();
  const warning = opening.opening.warning;
  // Named as its slab is: while it's in sight the page's own bar isn't needed (shell/warning-in-view), and would lie on the map.
  const line = warning && (
    <div role="group" aria-label={t("Official warning: {name}", { name: warning.name })} className="shrink-0">
      <AlertRow row={lineOf(warning, opening.say)} inline className="min-h-11 md:px-6" />
    </div>
  );

  // Whether the slab is still in view.
  const leads = !!warning;
  useEffect(() => {
    if (!leads || !lead.current || !box.current) return;
    const io = new IntersectionObserver(([e]) => setGone(!!e && !e.isIntersecting), { root: box.current, rootMargin: `-${LINE_H}px 0px 0px 0px` });
    io.observe(lead.current);
    return () => {
      io.disconnect();
      setGone(false);
    };
  }, [leads]);

  // Another tab's list starts at its top; with little room under the tabs they move up first.
  const pressed = useRef(false);
  const lineH = warning ? measured || LINE_H : 0;
  useLayoutEffect(() => {
    const el = box.current;
    const bar = tabs.current;
    if (!pressed.current || !el || !bar) return;
    pressed.current = false;
    const above = bar.previousElementSibling instanceof HTMLElement ? bar.previousElementSibling.offsetHeight : 0;
    el.scrollTo({ top: el.clientHeight - above - bar.offsetHeight < LIST_MIN ? Math.max(0, above - lineH) : 0 });
  }, [tab, lineH]);
  const choose = (v: PanelTab) => {
    pressed.current = v !== tab;
    onTab(v);
  };

  return (
    <aside aria-label={t("Warnings and radar layers")} data-chrome className="on-frame relative z-10 flex min-h-0 shrink-0 flex-col border-r border-line" style={{ width }}>
      <PlaceHeader
        className="border-b border-line"
        name={<ColumnName />}
        right={
          <IconButton label={t("Hide panel")} data-panel-toggle onClick={onHide} className="size-[min(2.75rem,52px)]">
            <PanelLeftClose className="size-[min(1.25rem,24px)]" aria-hidden />
          </IconButton>
        }
      />
      <div className="relative min-h-0 flex-1">
        {/* Hidden, not taken away, while a detail is in front: the list keeps its place for the way back. */}
        <div ref={box} inert={!!detail} className={cn("absolute inset-0 overflow-y-auto overscroll-contain", detail && "invisible")}>
          <div>
            <div ref={lead} data-names-first className={cn("[--bar-beside:9.75rem] [--bar-pl:1.5rem]", NAMES_FIRST)}>
              <OpeningLead model={opening} size={low ? "bar" : "full"} mapped={mapped && "keyed"} />
            </div>
            <StormTracking model={opening} mapped={mapped && "keyed"} className={cn((opening.opening.kind === "storm" || opening.opening.kind === "unknown") && "border-t border-line")} />
            <CheckLine model={opening} bar={low} className="border-t-0 px-4 md:px-6" />
            <ReadingLine model={opening} className="border-t border-line px-4 py-2.5 md:px-6" />
          </div>
          <div ref={tabs} className="sticky z-[2] border-y border-line bg-surface-1" style={{ top: lineH }}>
            <PanelTabs items={items} value={tab} onChange={choose} />
          </div>
          {/* What the keyboard reaches in the list stops below the warning's line and the tabs, not under them. */}
          <div className="[&_:is(a,button,input,select)]:scroll-mt-[var(--stuck)] [&_:is(a,button,input,select)]:scroll-mb-2" style={{ "--stuck": `${lineH + 56}px` } as React.CSSProperties}>
            <TabBody tab={tab} data={d} selection={selection} actions={actions} />
          </div>
        </div>
        {line && gone && !detail && (
          <div ref={lineRef} className="absolute inset-x-0 top-0 z-[3]">
            {line}
          </div>
        )}
        {detail && (
          <div className="on-frame absolute inset-0 flex min-h-0 flex-col">
            {line}
            <div className="shrink-0 border-b border-line">
              <DetailHeader active={detail} onBack={onBack} />
            </div>
            <DetailBox active={detail} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <SelectionDetail active={detail} data={d} opening={opening} onFocus={actions.focusPoint} className="p-4 md:px-6" />
            </DetailBox>
          </div>
        )}
      </div>
    </aside>
  );
}

/** The column while it's hidden: the place and the way back in, and a small slab when a warning leads. */
export function HiddenColumn({ opening, mapped, count, onShow, className }: { opening: OpeningModel; mapped: boolean; /** Warnings nearby. */ count: number; onShow: () => void; className?: string }) {
  const t = useT();
  return (
    <div {...MAP_OVERLAY} data-chrome className={cn("on-frame map-card pointer-events-auto min-w-0 overflow-hidden", NAMES_FIRST, className)}>
      <PlaceHeader
        className="overflow-clip bg-transparent! pl-4"
        name={<ColumnName />}
        right={
          <IconButton label={t("Warnings & layers")} data-panel-toggle onClick={onShow} className="h-[min(2.75rem,52px)] w-auto min-w-[min(2.75rem,52px)] gap-1.5 px-[8px]">
            <PanelLeftOpen className="size-[min(1.25rem,24px)]" aria-hidden />
            {count > 0 && <span className="text-sm font-semibold tabular">{count}</span>}
          </IconButton>
        }
      />
      <div data-names-first>
        <OpeningLead model={opening} size="bar" mapped={mapped && "keyed"} />
      </div>
      {/* A storm lost from sight, or due and not seen, has nothing on the map: here it would go unsaid. Under a warning the slab says what to do. */}
      {opening.trackNote && !opening.opening.warning && <StormTracking model={opening} size="compact" mapped={mapped && "keyed"} className="border-t border-line" />}
    </div>
  );
}

/**
 * Whether the column is open. `show`: its own buttons, after which the focus goes to the one that does the opposite.
 * A detail that needs the column opens it (`forDetail`), and `afterDetail` hides it again if that's why it was open.
 */
export function useColumnOpen(initial: () => boolean) {
  const [open, setOpen] = useState(initial);
  const pressed = useRef(false);
  const borrowed = useRef(false);
  useLayoutEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    document.querySelector<HTMLElement>("[data-panel-toggle]")?.focus({ preventScroll: true });
  }, [open]);
  const show = useCallback((next: boolean) => {
    pressed.current = true;
    borrowed.current = false;
    setOpen(next);
  }, []);
  const forDetail = useCallback(() => {
    setOpen((was) => {
      if (!was) borrowed.current = true;
      return true;
    });
  }, []);
  const afterDetail = useCallback(() => {
    if (!borrowed.current) return;
    borrowed.current = false;
    setOpen(false);
  }, []);
  return { open, show, forDetail, afterDetail };
}
