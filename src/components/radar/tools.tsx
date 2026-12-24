"use client";

import type { PlaceZone } from "@/lib/clock";
import type { Map as MlMap } from "maplibre-gl";
import { CalendarClock, Clapperboard, Minus, Navigation2, PencilLine, Plus, Ruler, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useMapTilt, type MapTilt } from "@/hooks/use-map-tilt";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { IconButton } from "../ui/button";
import { Skeleton } from "../ui/misc";
import { PartFailed } from "../ui/part-failed";
import { GHOST_BUTTON } from "./time-bar";

/** What's open over the map. Drawing and measuring each take the map's clicks: one at a time. */
export function useRadarTools() {
  const [archive, setArchive] = useState(false);
  const [key, setKey] = useState(false);
  const [menu, setMenu] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const drawing = useDrawStore((s) => s.open);
  const setDrawing = useDrawStore((s) => s.setOpen);
  return useMemo(
    () => ({
      archive,
      setArchive,
      key,
      setKey,
      menu,
      setMenu,
      exporting,
      setExporting,
      measuring,
      setMeasuring,
      drawing,
      toggleDrawing: () => {
        setDrawing(!drawing);
        setMeasuring(false);
      },
      toggleMeasuring: () => {
        setMeasuring(!measuring);
        setDrawing(false);
      },
    }),
    [archive, key, menu, exporting, measuring, drawing, setDrawing],
  );
}
export type RadarTools = ReturnType<typeof useRadarTools>;

/** The four tools, the same in the strip and the menu. `short`: what's written on the button; `label`: what it does. */
function useToolList(tools: RadarTools, map: MlMap | null) {
  return [
    { id: "archive", Icon: CalendarClock, short: "Archive", label: "Radar archive", on: tools.archive, press: () => tools.setArchive(!tools.archive), disabled: false },
    { id: "measure", Icon: Ruler, short: "Measure", label: "Measure distance and bearing", on: tools.measuring, press: tools.toggleMeasuring, disabled: false },
    { id: "draw", Icon: PencilLine, short: "Draw", label: "Draw on the map", on: tools.drawing, press: tools.toggleDrawing, disabled: false },
    { id: "export", Icon: Clapperboard, short: "Export", label: "Export loop", on: undefined, press: () => tools.setExporting(true), disabled: !map },
  ] as const;
}

/** Zooms like the map's own buttons, and tells the page the person has the map now. */
function useZoom(map: MlMap | null, onTouch: () => void) {
  return useCallback(
    (by: 1 | -1) => (e: React.MouseEvent) => {
      onTouch();
      if (by > 0) map?.zoomIn({}, { originalEvent: e.nativeEvent });
      else map?.zoomOut({}, { originalEvent: e.nativeEvent });
    },
    [map, onTouch],
  );
}

const TILT_LABEL = { tilt: "Tilt the map", flat: "Flat again, north up" } as const;

/** What the tilt button shows: "3D" on a flat map, else an arrow that points north and leans as the map does. */
function TiltMark({ tilt }: { tilt: MapTilt }) {
  if (tilt.flat) return <span aria-hidden className="grid h-[min(1.25rem,25px)] place-items-center text-[min(0.9375rem,19px)] font-bold">3D</span>;
  return <Navigation2 className="size-[min(1.25rem,25px)] fill-current" style={{ transform: `rotateX(${tilt.pitch}deg) rotateZ(${-tilt.bearing}deg)` }} aria-hidden />;
}

/** While 3D terrain is on: lays the map flat again, and tilts a flat one. One square of the zoom box, or a small button. */
export function TiltButton({ map, className }: { map: MlMap | null; className?: string }) {
  const t = useT();
  const tilt = useMapTilt(map);
  if (!tilt) return null;
  const label = t(tilt.flat ? TILT_LABEL.tilt : TILT_LABEL.flat);
  return (
    <button type="button" aria-label={label} title={label} onClick={tilt.toggle} className={cn(ZOOM_BUTTON, className)}>
      <TiltMark tilt={tilt} />
    </button>
  );
}

const STRIP_BUTTON =
  "flex min-h-[50px] w-full flex-col items-center justify-center gap-[3px] px-1 text-[min(0.75rem,16px)] leading-[1.17] font-medium text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 aria-pressed:bg-surface-3 aria-pressed:text-accent [--focus-offset:-3px]";

/** Desktop: zoom, the way back to flat in 3D, and tools down the right edge of the map, each with its name. */
export const ToolStrip = memo(function ToolStrip({ map, tools, onTouch, className }: { map: MlMap | null; tools: RadarTools; onTouch: () => void; className?: string }) {
  const t = useT();
  const zoom = useZoom(map, onTouch);
  const list = useToolList(tools, map);
  const tilt = useMapTilt(map);
  return (
    <div {...MAP_OVERLAY} data-chrome role="group" aria-label={t("Map tools")} className={cn("on-frame map-card flex w-[max(74px,min(4.625rem,108px))] flex-col overflow-hidden py-1", className)}>
      <button type="button" className={STRIP_BUTTON} onClick={zoom(1)}>
        <Plus className="size-[min(1.25rem,25px)]" aria-hidden />
        {t("Zoom in")}
      </button>
      <button type="button" className={STRIP_BUTTON} onClick={zoom(-1)}>
        <Minus className="size-[min(1.25rem,25px)]" aria-hidden />
        {t("Zoom out")}
      </button>
      {tilt && (
        <button type="button" className={STRIP_BUTTON} aria-label={t(tilt.flat ? TILT_LABEL.tilt : TILT_LABEL.flat)} title={t(tilt.flat ? TILT_LABEL.tilt : TILT_LABEL.flat)} onClick={tilt.toggle}>
          <TiltMark tilt={tilt} />
          {t(tilt.flat ? "Tilt map" : "Flat map")}
        </button>
      )}
      <hr className="mx-auto my-1 w-11 border-line" />
      {list.map(({ id, Icon, short, label, on, press, disabled }) => (
        <button key={id} type="button" className={STRIP_BUTTON} aria-label={t(label)} title={t(label)} aria-pressed={on} disabled={disabled} onClick={press}>
          <Icon className="size-[min(1.25rem,25px)]" aria-hidden />
          <span className="max-w-full truncate">{t(short)}</span>
        </button>
      ))}
    </div>
  );
});

/** Buttons in the zoom box: 44 px, a little larger with larger text. */
export const ZOOM_BUTTON = "grid size-[min(2.75rem,54px)] place-items-center text-ink transition-colors hover:bg-surface-3 [--focus-offset:-3px]";

/** Phones: the two zoom buttons (and the way back to flat in 3D), after the way out of the warning's view (`before`) while the map shows it. The tools are behind "Tools". */
export const ZoomPair = memo(function ZoomPair({ map, onTouch, before, hidden = false, className }: { map: MlMap | null; onTouch: () => void; before?: React.ReactNode; /** Two fingers do it: seen only with the keyboard on it, or with large text. */ hidden?: boolean; className?: string }) {
  const t = useT();
  const zoom = useZoom(map, onTouch);
  return (
    <div {...MAP_OVERLAY} data-chrome role="group" aria-label={t("Zoom")} className={cn("on-frame map-card flex shrink-0 divide-x divide-line overflow-hidden", hidden && "min-[20rem]:not-focus-within:sr-only", className)}>
      {before}
      <TiltButton map={map} />
      <button type="button" aria-label={t("Zoom in")} onClick={zoom(1)} className={ZOOM_BUTTON}>
        <Plus className="size-[21px]" aria-hidden />
      </button>
      <button type="button" aria-label={t("Zoom out")} onClick={zoom(-1)} className={ZOOM_BUTTON}>
        <Minus className="size-[21px]" aria-hidden />
      </button>
    </div>
  );
});

/** Phones: the "Tools" button, and the four tools over the map while it's open. */
export function ToolsMenu({ map, tools }: { map: MlMap | null; tools: RadarTools }) {
  const t = useT();
  const list = useToolList(tools, map);
  const button = useRef<HTMLButtonElement>(null);
  const { menu, setMenu } = tools;
  const using = tools.measuring || tools.drawing || tools.archive;
  return (
    <>
      <button ref={button} type="button" aria-expanded={menu} onClick={() => setMenu(!menu)} className={cn(GHOST_BUTTON, t("Tools").length > 7 && "px-[calc(6*var(--u))] text-[calc(12.5*var(--u))]", using && "border-accent text-accent")}>
        {t("Tools")}
      </button>
      {menu && (
        <MenuBox button={button} onClose={() => setMenu(false)}>
          {list.map(({ id, Icon, label, on, press, disabled }) => (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => {
                // Focus goes back to "Tools" first, so what opens next returns there when it closes.
                button.current?.focus({ preventScroll: true });
                setMenu(false);
                press();
              }}
              className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 aria-pressed:text-accent [--focus-offset:-3px]"
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              {t(label)}
            </button>
          ))}
        </MenuBox>
      )}
    </>
  );
}

function MenuBox({ button, onClose, children }: { button: React.RefObject<HTMLButtonElement | null>; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  usePanelFocus(box, "tools");
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!box.current?.contains(at) && !button.current?.contains(at)) onClose();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [button, onClose]);
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="group"
      aria-label={t("Tools")}
      {...MAP_OVERLAY}
      className="on-frame map-card absolute right-3 bottom-[calc(100%+8px)] z-40 w-max max-w-[calc(100%-24px)] py-1 shadow-xl outline-none"
    >
      {children}
    </div>
  );
}

/** Its code comes with the Layers tab's, once the page is quiet. */
const loadPicker = () => import("./archive-picker").then((m) => m.ArchivePicker);

/** Pick a past date, over the map. */
export function ArchivePanel({ timeZone, onEvent, onClose, className }: { timeZone?: PlaceZone; onEvent: (e: ArchiveEvent) => void; onClose: () => void; className?: string }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  usePanelFocus(box, "archive");
  const { Part: Picker, failed, gone, retry } = useDialogPart(loadPicker, true);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={t("Radar archive")} {...MAP_OVERLAY} data-chrome className={cn("on-frame map-card pointer-events-auto overflow-y-auto overscroll-contain p-3.5 outline-none", className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{t("Radar archive")}</h3>
        <IconButton size="sm" label={t("Close")} onClick={onClose} className="-mr-1.5">
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      {Picker ? <Picker timeZone={timeZone} onEvent={onEvent} /> : failed ? <PartFailed text={t("This couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} className="min-h-40" /> : <Skeleton className="h-52" />}
    </div>
  );
}
