"use client";

import type { Map as MlMap } from "maplibre-gl";
import { ArrowUpRight, Circle, Eraser, Hand, Minus, PenLine, Redo2, Type, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { isTyping, useHotkeys } from "@/hooks/use-hotkeys";
import { useMapAwake } from "@/hooks/use-map-asleep";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { colorName } from "@/lib/color-names";
import { DRAW_COLORS, DRAW_WIDTHS, type DrawKind, type LonLat } from "@/lib/draw/shapes";
import { simplify } from "@/lib/draw/simplify";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { useAirShared } from "../broadcast/air-shared";
import { IconButton } from "../ui/button";
import { drawingScale } from "./drawing-layer";

type Pt = { x: number; y: number };
/** On a phone's drawing bar the buttons share its width, as tall as a finger needs: at their full width the last one lay outside a small phone. */
const SHARED = "pointer-coarse:min-w-0! pointer-coarse:flex-1";
const loadKeys = () => import("./draw-keys").then((m) => m.DrawKeys);
const newId = () => Math.random().toString(36).slice(2, 10);

export const DRAW_TOOLS: { id: DrawKind | null; label: string; Icon: typeof PenLine; key: string }[] = [
  { id: null, label: "Move the map", Icon: Hand, key: "m" },
  { id: "pen", label: "Pen", Icon: PenLine, key: "p" },
  { id: "line", label: "Line", Icon: Minus, key: "l" },
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight, key: "a" },
  { id: "circle", label: "Circle", Icon: Circle, key: "c" },
  { id: "text", label: "Text", Icon: Type, key: "t" },
];

/** The stroke being drawn, in screen pixels, before it becomes a shape. */
function paintPreview(g: CanvasRenderingContext2D, tool: DrawKind, pts: readonly Pt[], color: string, width: number, scale: number) {
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  if (pts.length < 2) return;
  const ratio = g.canvas.width / g.canvas.clientWidth || 1;
  g.save();
  g.scale(ratio, ratio);
  g.lineCap = "round";
  g.lineJoin = "round";
  const path = () => {
    g.beginPath();
    if (tool === "circle") {
      const r = Math.hypot(pts.at(-1)!.x - pts[0]!.x, pts.at(-1)!.y - pts[0]!.y);
      g.arc(pts[0]!.x, pts[0]!.y, r, 0, Math.PI * 2);
    } else {
      const line = tool === "pen" ? pts : [pts[0]!, pts.at(-1)!];
      g.moveTo(line[0]!.x, line[0]!.y);
      for (const p of line.slice(1)) g.lineTo(p.x, p.y);
    }
  };
  path();
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = (width + 3) * scale;
  g.stroke();
  path();
  g.strokeStyle = color;
  g.lineWidth = width * scale;
  g.stroke();
  if (tool === "arrow") {
    const a = pts[0]!;
    const b = pts.at(-1)!;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const s = (width >= 6 ? 16 : 11) * scale;
    g.beginPath();
    g.moveTo(b.x + Math.cos(ang) * s * 0.4, b.y + Math.sin(ang) * s * 0.4);
    g.lineTo(b.x + Math.cos(ang + 2.6) * s, b.y + Math.sin(ang + 2.6) * s);
    g.lineTo(b.x + Math.cos(ang - 2.6) * s, b.y + Math.sin(ang - 2.6) * s);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  g.restore();
}

/**
 * Takes the pointer while a drawing tool is picked (the "move" tool hands
 * the map back): strokes preview on a canvas and become shapes pinned to
 * the map when the pointer lifts. Text opens a small field where you click.
 */
export function DrawCanvas({ map }: { map: MlMap | null }) {
  const t = useT();
  const { tool, color, width, add } = useDrawStore();
  const scale = useAirShared(drawingScale);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pts = useRef<Pt[]>([]);
  const drawing = useRef(false);
  const [label, setLabel] = useState<{ at: Pt; text: string } | null>(null);
  // The label being typed, read once when it's placed (Enter, then the field closing, must not add it twice).
  const labelRef = useRef(label);
  useEffect(() => {
    labelRef.current = label;
  });
  useMapAwake(!!label);

  // Keep the canvas at the element's size, sharp on high-density screens. It's
  // only there once a tool is picked and the map exists.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const fit = () => {
      const r = window.devicePixelRatio || 1;
      c.width = Math.round(c.clientWidth * r);
      c.height = Math.round(c.clientHeight * r);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, [tool, map]);

  if (!tool || !map) return null;
  const local = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toMap = (p: Pt): LonLat => {
    const ll = map.unproject([p.x, p.y]);
    return [ll.lng, ll.lat];
  };
  const preview = () => {
    const g = canvas.current?.getContext("2d");
    if (g) paintPreview(g, tool, pts.current, color, width, scale);
  };

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const p = local(e);
    if (tool === "text") {
      // No mouse events after this, so the click doesn't take the focus from the new field.
      e.preventDefault();
      // Nor from an open one, which then never blurs: place what was typed there first.
      if (labelRef.current) placeLabel();
      setLabel({ at: p, text: "" });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    pts.current = [p];
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawing.current) return;
    const p = local(e);
    const last = pts.current.at(-1)!;
    if (tool === "pen") {
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) pts.current.push(p);
    } else pts.current = [pts.current[0]!, p];
    preview();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const raw = pts.current;
    pts.current = [];
    preview();
    if (raw.length < 2) return;
    const a = raw[0]!;
    const b = raw.at(-1)!;
    // A tap isn't a shape.
    if (tool !== "pen" && Math.hypot(b.x - a.x, b.y - a.y) < 6) return;
    const line = tool === "pen" ? simplify(raw, 1.2) : [a, b];
    add({ id: newId(), kind: tool, color, width, points: line.map(toMap) });
  };
  const placeLabel = () => {
    const l = labelRef.current;
    labelRef.current = null;
    if (l?.text.trim()) add({ id: newId(), kind: "text", color, width, points: [toMap(l.at)], text: l.text.trim().slice(0, 60) });
    setLabel(null);
  };

  return (
    <div
      className={cn("absolute inset-0 z-30 touch-none", tool === "text" ? "cursor-text" : "cursor-crosshair")}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={(e) => map.zoomTo(map.getZoom() - Math.sign(e.deltaY) * 0.5, { around: map.unproject([e.nativeEvent.offsetX, e.nativeEvent.offsetY]) })}
    >
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" />
      {label && (
        <input
          autoFocus
          aria-label={t("Label text")}
          value={label.text}
          maxLength={60}
          placeholder={t("Type, then Enter")}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setLabel({ ...label, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") placeLabel();
            if (e.key === "Escape") setLabel(null);
            e.stopPropagation();
          }}
          onBlur={placeLabel}
          className="absolute h-8 w-56 -translate-y-1/2 rounded-[var(--radius-control)] border border-line-strong bg-surface-1/95 px-2 text-[0.875rem] font-semibold outline-none"
          style={{ left: label.at.x, top: label.at.y, color }}
        />
      )}
    </div>
  );
}

/** M P L A C T for the tools, Ctrl+Z / Ctrl+Shift+Z, Esc to stop drawing. */
export function useDrawKeys(on = true) {
  const s = useDrawStore();
  const keys: Record<string, (e: KeyboardEvent) => void> = {
    Escape: () => s.setOpen(false),
    // Not while typing: a text field's own undo has those keys.
    "mod+z": (e: KeyboardEvent) => !isTyping(e.target) && (e.shiftKey ? s.redo() : s.undo()),
    "mod+y": (e: KeyboardEvent) => !isTyping(e.target) && s.redo(),
  };
  for (const tool of DRAW_TOOLS) keys[tool.key] = () => s.setTool(tool.id);
  useHotkeys(keys, on);
}

/**
 * The drawing toolbar: tools, colours, line width, undo/redo and clear.
 * Broadcast mode has one of its own, with words
 * (components/broadcast/draw-bar.tsx).
 */
export function DrawToolbar({ map, wide = false }: { map: MlMap | null; /** Two rows instead of one long column, where the map isn't tall enough for that. */ wide?: boolean }) {
  const t = useT();
  const s = useDrawStore();
  useDrawKeys();
  const box = useRef<HTMLDivElement>(null);
  usePanelFocus(box, "draw");
  // Drawing with the keyboard, under a cross in the map's middle.
  const { Part: Keys } = useDialogPart(loadKeys, true);
  const row = wide ? "flex items-center justify-between gap-0.5" : "contents";
  const line = !wide && <span className="my-1 h-px w-6 bg-line" aria-hidden />;
  const close = (
    <IconButton size="sm" label={t("Stop drawing")} onClick={() => s.setOpen(false)} className={cn(wide && SHARED)}>
      <X className="size-4" aria-hidden />
    </IconButton>
  );

  return (
    <>
      {Keys && map && <Keys map={map} box={box} wide={wide} />}
      <div
        ref={box}
        tabIndex={-1}
        role="toolbar"
        aria-label={t("Drawing tools")}
        className={cn(
          "absolute z-40 max-h-[calc(100%-var(--slab-h,0px)-12px)] gap-0.5 overflow-y-auto py-1.5",
          // Small maps: at the top (under a phone's alerts), clear of the zoom buttons.
          wide ? "top-[calc(var(--slab-h,0px)+6px)]" : "top-1/2 -translate-y-1/2",
          "on-frame map-card right-[var(--map-tools-right,12px)] flex flex-col outline-none",
          wide ? "max-w-[calc(100%-20px)] px-1.5 pointer-coarse:w-[336px]" : "w-11 items-center",
        )}
      >
        <div className={row}>
          {DRAW_TOOLS.map(({ id, label, Icon, key }) => (
            <IconButton key={label} size="sm" label={`${t(label)} (${key.toUpperCase()})`} aria-pressed={s.tool === id} onClick={() => s.setTool(id)} className={cn(wide && SHARED, s.tool === id && "bg-(--map-card-on) text-ink")}>
              <Icon className="size-4" aria-hidden />
            </IconButton>
          ))}
          {wide && close}
        </div>
        {line}
        <div className={row}>
          {DRAW_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t("Color {c}", { c: t(colorName(c)) })}
              aria-pressed={s.color === c}
              onClick={() => s.setColor(c)}
              className={cn("grid shrink-0 place-items-center rounded-[var(--radius-control)] p-0.5", wide && "pointer-coarse:h-11 pointer-coarse:flex-1 pointer-coarse:p-0")}
            >
              <span className={cn("rounded-full border-2", wide ? "size-6" : "size-5", s.color === c ? "border-ink" : "border-transparent")} style={{ background: c }} />
            </button>
          ))}
          <button
            type="button"
            aria-label={s.width === DRAW_WIDTHS[1] ? t("Thick lines") : t("Thin lines")}
            title={t("Line width")}
            onClick={() => s.setWidth(s.width === DRAW_WIDTHS[0] ? DRAW_WIDTHS[1] : DRAW_WIDTHS[0])}
            className={cn("flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-surface-2", wide && "pointer-coarse:h-11 pointer-coarse:flex-1")}
          >
            <span className="w-5 rounded-full" style={{ height: s.width === DRAW_WIDTHS[1] ? 6 : 3, background: s.color }} />
          </button>
          {line}
          <IconButton size="sm" label={t("Undo")} disabled={!s.past.length} onClick={s.undo} className={cn(wide && SHARED)}>
            <Undo2 className="size-4" aria-hidden />
          </IconButton>
          <IconButton size="sm" label={t("Redo")} disabled={!s.future.length} onClick={s.redo} className={cn(wide && SHARED)}>
            <Redo2 className="size-4" aria-hidden />
          </IconButton>
          <IconButton size="sm" label={t("Clear the drawing")} disabled={!s.shapes.length} onClick={s.clear} className={cn(wide && SHARED)}>
            <Eraser className="size-4" aria-hidden />
          </IconButton>
        </div>
        {!wide && close}
      </div>
    </>
  );
}
