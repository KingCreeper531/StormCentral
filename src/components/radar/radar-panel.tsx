"use client";

import { ChevronLeft } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { useT } from "@/lib/i18n/use-t";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { cn } from "@/lib/utils";
import { IconButton } from "../ui/button";
import { Skeleton } from "../ui/misc";
import { PartFailed } from "../ui/part-failed";
import { onRovingKey } from "../ui/roving";
import { HazardSwatch } from "./alert-list";
import { selectionTitle, type ActiveSelection, type Selection, type SelectionKind } from "./radar-selection";
import type { RadarData } from "./use-radar-data";
import type { PanelTab, PanelTabItem } from "./use-radar-tabs";
import { WarningsTab } from "./warnings-tab";

/**
 * Reports 5, Warnings 1, Storms, Layers, Chasers: in one row that scrolls sideways when the names are longer than
 * the panel. Tab stops at the active one; the arrow keys move between them.
 */
/** The names fade out at both ends of the row: there are more to that side. */
const FADE = "[mask-image:linear-gradient(to_right,transparent,black_14px,black_calc(100%-14px),transparent)]";

/** Where a row must be scrolled to so that one of its items is in sight whole; where it is when it already is. */
export function scrollToShow(left: number, width: number, scrolled: number, room: number): number {
  if (left < scrolled) return left - 16;
  return left + width > scrolled + room ? left + width - room + 16 : scrolled;
}

export function PanelTabs({ items, value, onChange, className }: { items: PanelTabItem[]; value: PanelTab; onChange: (v: PanelTab) => void; className?: string }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  // The chosen one in sight, moving only this row (scrollIntoView would scroll the panel too).
  // Again when the row gets narrower: the frame's time comes in beside it once the loop plays.
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const show = () => {
      const on = el.querySelector<HTMLElement>("[aria-selected=true]");
      if (on) el.scrollLeft = scrollToShow(on.offsetLeft, on.offsetWidth, el.scrollLeft, el.clientWidth);
    };
    show();
    const ro = new ResizeObserver(show);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={t("Warnings and layers")}
      onKeyDown={(e) => onRovingKey(e, "tab")}
      className={cn("no-scrollbar relative flex min-w-0 justify-between gap-x-2.5 overflow-x-auto px-4 [--focus-offset:-3px] md:pr-3.5 md:pl-6 xl:pr-6", FADE, className)}
    >
      {items.map((i) => {
        const on = i.value === value;
        return (
          <button
            key={i.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(i.value)}
            className={cn(
              "min-h-[42px] shrink-0 border-y-[3px] border-transparent py-1 text-[0.84375rem] md:max-lg:text-[0.78125rem] md:max-lg:tracking-[-0.01em] leading-tight font-medium whitespace-nowrap tabular transition-colors pointer-coarse:min-h-11",
              on ? "border-b-accent font-[650] text-ink" : "text-ink-2 hover:text-ink forced-colors:border-[Canvas]",
            )}
          >
            {i.label}
            {!!i.count && ` ${i.count}`}
          </button>
        );
      })}
    </div>
  );
}

/** What the panel's lists do on the map. */
export interface PanelActions {
  /** Selects a warning and frames its area. */
  focusAlert: (a: WeatherAlert) => void;
  /** Selects something and centres the map on it. */
  focusPoint: (kind: SelectionKind, id: string, lon: number, lat: number) => void;
  /** A past storm was picked: frame where it was. */
  showEvent: (e: ArchiveEvent) => void;
}

const loadLayers = () => import("./layers-tab").then((m) => m.LayersTab);
const loadChasers = () => import("./chaser-streams").then((m) => m.ChaserStreams);
const loadStorms = () => import("./storms-tab").then((m) => m.StormsTab);
const loadReports = () => import("./reports-tab").then((m) => m.ReportsTab);

/** The chosen tab's contents, the same in the desktop column and the phone sheet. */
export function TabBody({ tab, data: d, selection, actions }: { tab: PanelTab; data: RadarData; selection: Selection | null; actions: PanelActions }) {
  const t = useT();
  const { Part: Layers, ...layers } = useDialogPart(loadLayers, tab === "radar");
  const { Part: Storms, ...storms } = useDialogPart(loadStorms, tab === "storms");
  const { Part: Reports, ...reports } = useDialogPart(loadReports, tab === "reports");
  const { Part: Chasers, ...chasers } = useDialogPart(loadChasers, tab === "chasers");
  const waits = ({ failed, gone, retry }: typeof layers) => (failed ? <PartFailed text={t("This couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} className="min-h-40" /> : <Skeleton className="m-4 h-96" />);
  switch (tab) {
    case "reports":
      return Reports ? <Reports data={d} selection={selection} onFocus={actions.focusPoint} /> : waits(reports);
    case "alerts":
      return <WarningsTab data={d} selectedId={selection?.kind === "alert" ? selection.id : null} onFocus={actions.focusAlert} />;
    case "storms":
      return Storms ? <Storms data={d} selection={selection} onFocus={actions.focusPoint} /> : waits(storms);
    case "radar":
      return Layers ? <Layers data={d} onEvent={actions.showEvent} onFocus={actions.focusPoint} /> : waits(layers);
    case "chasers":
      return (
        <div className="md:px-2">
          {Chasers ? (
            <Chasers
              streams={d.streams}
              chaserFor={d.chaserForStream}
              onShowOnMap={(c) => {
                d.setRadar({ showChasers: true });
                actions.focusPoint("chaser", c.username, c.lon, c.lat);
              }}
              now={d.now}
            />
          ) : (
            waits(chasers)
          )}
        </div>
      );
  }
}

/** Over a detail that takes the list's place: the way back, and what it is. With large text the buttons keep their size and the rest goes under the title, so its words stay whole. */
export function DetailHeader({ active, onBack, children }: { active: ActiveSelection; onBack: () => void; children?: React.ReactNode }) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-2 [--spacing:4px] py-0.5 pr-1.5 pl-1 md:pl-2.5">
      <IconButton label={t("Back to list")} onClick={onBack} className="pointer-fine:size-10">
        <ChevronLeft className="size-5" aria-hidden />
      </IconButton>
      {active.kind === "alert" && <HazardSwatch color={active.alert.color} event={active.alert.event} />}
      <h2 id={id} className="min-w-0 flex-1 basis-[6.5rem] text-sm leading-tight font-semibold break-words text-ink">
        {selectionTitle(active, t)}
      </h2>
      {children}
    </div>
  );
}

/** Around a detail: the focus goes in when it opens (and for the next one picked), and back when it closes. */
export function DetailBox({ active, scrollBack, className, children }: { active: ActiveSelection; /** The list it was opened from comes back into view. */ scrollBack?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  usePanelFocus(ref, `${active.kind}-${active.id}`, { scrollBack });
  return (
    <div ref={ref} tabIndex={-1} className={cn("outline-none", className)}>
      {children}
    </div>
  );
}
