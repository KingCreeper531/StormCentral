"use client";

import type { Map as MlMap } from "maplibre-gl";
import { CalendarClock, Clapperboard, Minus, PencilLine, Plus, Ruler } from "lucide-react";
import { memo, useMemo, useRef, useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { untilThere } from "@/lib/until-there";
import { useCanDraw } from "@/lib/map/can-draw";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { MapTool } from "./on-demand";
import { GHOST_BUTTON } from "./time-bar";

const menuBox = () => import("./tools-menu-box").then((m) => m.ToolsMenuBox);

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
  const none = !useCanDraw();
  return [
    { id: "archive", Icon: CalendarClock, short: "Archive", label: "Radar archive", on: tools.archive, press: () => tools.setArchive(!tools.archive), disabled: false },
    { id: "measure", Icon: Ruler, short: "Measure", label: "Measure distance and bearing", on: tools.measuring, press: tools.toggleMeasuring, disabled: none },
    { id: "draw", Icon: PencilLine, short: "Draw", label: "Draw on the map", on: tools.drawing, press: tools.toggleDrawing, disabled: none },
    { id: "export", Icon: Clapperboard, short: "Export", label: "Export loop", on: undefined, press: () => tools.setExporting(true), disabled: !map },
  ] as const;
}

/** What the zoom buttons move, and those that move the map: the map, or the camera before there's one (./map-stage). */
export interface Zooms {
  getContainer(): HTMLElement;
  panBy(by: [number, number], o?: object, e?: { originalEvent?: unknown }): unknown;
  zoomIn(o?: object, e?: { originalEvent?: unknown }): unknown;
  zoomOut(o?: object, e?: { originalEvent?: unknown }): unknown;
}

/** Zooms like the map's own buttons, and tells the page the person has the map now. */
function useZoom(map: Zooms | null, onTouch: () => void) {
  const disabled = !useCanDraw();
  return (by: 1 | -1) => ({
    disabled,
    onClick: (e: React.MouseEvent) => {
      // Nothing to move: then it isn't the person's map yet either, and still goes to a warning.
      if (!map) return;
      onTouch();
      map[by > 0 ? "zoomIn" : "zoomOut"]({}, { originalEvent: e.nativeEvent });
    },
  });
}

const threeD = untilThere(() => import("./three-d").then((m) => m.ThreeD));

/** The 3D button (./three-d). Its code comes once there's a map to tilt; its place is kept until then. */
export function ThreeDButton({ map, ...rest }: { map: MlMap | null; line: HTMLElement | null; wide?: boolean; className: string }) {
  const { Part } = usePart(threeD, !!map);
  if (map && Part) return <Part map={map} {...rest} />;
  return (
    <button disabled className={rest.className}>
      3D
    </button>
  );
}

const STRIP_BUTTON =
  "flex min-h-[50px] w-full flex-col items-center justify-center gap-[3px] px-1 text-[min(0.75rem,16px)] leading-[1.17] font-medium text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 aria-pressed:bg-surface-3 aria-pressed:text-accent [--focus-offset:-3px]";

/** Desktop: zoom, 3D and tools down the right edge of the map, each with its name. */
export const ToolStrip = memo(function ToolStrip({ map, early, tools, onTouch, line, className }: { map: MlMap | null; /** Zoomed until the map is there. */ early: Zooms | null; tools: RadarTools; onTouch: () => void; /** Where the 3D button says something. */ line: HTMLElement | null; className?: string }) {
  const t = useT();
  const zoom = useZoom(map ?? early, onTouch);
  const list = useToolList(tools, map);
  return (
    <div {...MAP_OVERLAY} data-chrome role="group" aria-label={t("Map tools")} className={cn("on-frame map-card flex w-[max(74px,min(4.625rem,108px))] flex-col overflow-hidden py-1", className)}>
      <button type="button" className={STRIP_BUTTON} {...zoom(1)}>
        <Plus className="size-[min(1.25rem,25px)]" aria-hidden />
        {t("Zoom in")}
      </button>
      <button type="button" className={STRIP_BUTTON} {...zoom(-1)}>
        <Minus className="size-[min(1.25rem,25px)]" aria-hidden />
        {t("Zoom out")}
      </button>
      <ThreeDButton map={map} line={line} wide className={STRIP_BUTTON} />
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
export const ZOOM_BUTTON = "grid size-[min(2.75rem,54px)] place-items-center text-ink transition-colors hover:bg-surface-3 disabled:opacity-45 [--focus-offset:-3px]";

/** Phones: the two zoom buttons, after the way out of the warning's view (`before`) while the map shows it. The tools are behind "Tools". */
export const ZoomPair = memo(function ZoomPair({ map, early, onTouch, before, hidden = false, className }: { map: MlMap | null; /** Zoomed until the map is there. */ early: Zooms | null; onTouch: () => void; before?: React.ReactNode; /** Two fingers do it: seen only with the keyboard on it, or with large text. */ hidden?: boolean; className?: string }) {
  const t = useT();
  const zoom = useZoom(map ?? early, onTouch);
  return (
    <div {...MAP_OVERLAY} data-chrome role="group" aria-label={t("Zoom")} className={cn("on-frame map-card flex shrink-0 divide-x divide-line overflow-hidden", hidden && "min-[20rem]:not-focus-within:sr-only", className)}>
      {before}
      <button type="button" aria-label={t("Zoom in")} {...zoom(1)} className={ZOOM_BUTTON}>
        <Plus className="size-[21px]" aria-hidden />
      </button>
      <button type="button" aria-label={t("Zoom out")} {...zoom(-1)} className={ZOOM_BUTTON}>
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
  /** Where the time bar begins: the menu stands on it. */
  const [barTop, setBarTop] = useState(0);
  const { menu, setMenu } = tools;
  const using = tools.measuring || tools.drawing || tools.archive;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={menu}
        onClick={(e) => {
          setBarTop(e.currentTarget.closest("[data-chrome]")?.getBoundingClientRect().top ?? 0);
          setMenu(!menu);
        }}
        className={cn(GHOST_BUTTON, t("Tools").length > 7 && "px-[calc(6*var(--u))] text-[calc(12.5*var(--u))]", using && "border-accent text-accent")}
      >
        {t("Tools")}
      </button>
      <MapTool
        load={menuBox}
        open={menu}
        onClose={() => setMenu(false)}
        props={{
          button,
          barTop,
          onClose: () => setMenu(false),
          children: (
            <>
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
            </>
          ),
        }}
      />
    </>
  );
}
