"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useRef, useState, type RefObject } from "react";
import { useMapAwake } from "@/hooks/use-map-asleep";
import type { LatLon } from "@/lib/geo";
import { LIMITS, type DrawKind, type LonLat } from "@/lib/draw/shapes";
import { drawBack, drawEnter, openPoint, samePoint, type DrawPoint } from "@/lib/map/key-points";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { KeyLine, MapCross, useMapKeys, usePointWords } from "../map/map-keys";
import { Told } from "../ui/told";

const newId = () => Math.random().toString(36).slice(2, 10);
const lonLat = (p: LatLon): LonLat => [p.lon, p.lat];

/**
 * Drawing with the keyboard (map-keys): two points make a line, an arrow or a circle, the pen goes on from its last one
 * until Enter is pressed twice in a place, and text is typed at the cross. Its code comes with the toolbar.
 */
export function DrawKeys({ map, box, wide }: { map: MlMap; box: RefObject<HTMLElement | null>; /** The toolbar is along the top of a small map: what the keys do goes to the bottom, beside the zoom buttons. */ wide: boolean }) {
  const t = useT();
  const say = usePointWords();
  const card = useRef<HTMLDivElement>(null);
  const { tool, color, width, shapes, add, undo, setOpen } = useDrawStore();
  const [begun, setBegun] = useState<{ tool: DrawKind | null; points: DrawPoint[] }>({ tool, points: [] });
  const [typing, setTyping] = useState<LatLon | null>(null);
  /** What was just done, until the map moves on. */
  const [done, setDone] = useState<{ text: string; at: LatLon } | null>(null);
  // Another tool starts anew; and what Undo took away isn't there to go on from.
  const points = begun.tool === tool ? begun.points.filter((p) => !p.id || shapes.some((s) => s.id === p.id)) : [];
  const keep = (next: DrawPoint[]) => setBegun({ tool, points: next });
  const open = openPoint(tool, points);
  useMapAwake(!!open || !!typing);

  const middle = useMapKeys({
    map,
    box,
    onPoint: (at) => {
      const enter = shapes.length < LIMITS.shapes && drawEnter(tool, points, at);
      if (!enter || !tool) return;
      if (enter.does === "text") return setTyping(at);
      if (enter.does === "start") {
        keep([{ at }]);
        return setDone({ text: `${say.set(1)}, ${say.where(at)}`, at });
      }
      if (enter.does === "finish") {
        keep([]);
        return setDone({ text: t("The line is finished"), at });
      }
      const id = newId();
      add({ id, kind: tool, color, width, points: [lonLat(enter.from), lonLat(at)] });
      keep([...points, { at, id }]);
      setDone({ text: say.set(points.length + 1, enter.from, at), at });
    },
    onBack: (at) => {
      const back = drawBack(points, shapes.at(-1)?.id);
      if (!back) return;
      if (back.shape) undo();
      keep(back.points);
      setDone({ text: say.back(points.length), at });
    },
    onEnd: () => setOpen(false),
  });

  const label = (text: string, key: boolean) => {
    if (typing && text) {
      add({ id: newId(), kind: "text", color, width, points: [lonLat(typing)], text });
      setDone({ text: t("“{text}” is on the map", { text }), at: typing });
    }
    setTyping(null);
    // The field had the keyboard: back to the tools, unless a click took it elsewhere.
    if (key) box.current?.focus({ preventScroll: true });
  };
  if (typing) return <LabelField at={map.project([typing.lon, typing.lat])} color={color} onDone={label} />;
  if (!middle) return null;
  const from = open && map.project([open.at.lon, open.at.lat]);
  const far = from && Math.hypot(middle.x - from.x, middle.y - from.y);
  const now = done && samePoint(done.at, middle.at) ? done.text : open ? say.between(open.at, middle.at) : say.where(middle.at);
  const keys =
    tool === "text" ? t("Arrows move the map, Enter opens the text field, Escape ends") : tool ? (tool === "pen" ? `${say.keys}. ${t("Enter twice in one place ends the line")}` : say.keys) : t("Arrows move the map, Escape ends");
  return (
    <>
      <div
        ref={card}
        className={cn(
          "on-frame map-card pointer-events-none absolute z-[35] w-max px-3 py-1.5 has-[[hidden]]:invisible",
          wide ? "bottom-3 left-[var(--map-tools-left,12px)] max-w-[calc(100%-130px)]" : "top-[var(--map-tools-top,12px)] left-[var(--map-tools-left,50%)] max-w-[calc(100%-24px)] translate-x-[var(--map-tools-shift,-50%)]",
        )}
      />
      <KeyLine into={card} over={map} x={middle.x} y={middle.y}>
        {keys}
      </KeyLine>
      {from && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 z-30 size-full" fill="none" stroke={color} strokeWidth={width} strokeDasharray="6 6" strokeLinecap="round">
          {tool === "circle" ? <circle cx={from.x} cy={from.y} r={far} /> : <line x1={from.x} y1={from.y} x2={middle.x} y2={middle.y} />}
          <circle cx={from.x} cy={from.y} r={5} fill="#fff" stroke="#000" strokeWidth={1.5} strokeDasharray="none" />
        </svg>
      )}
      <MapCross x={middle.x} y={middle.y} />
      <Told>{now}</Told>
    </>
  );
}

/** The text for a label, where it goes: like the one a click opens (draw-tools). */
function LabelField({ at, color, onDone }: { at: { x: number; y: number }; color: string; /** `key`: Enter or Escape, not a click elsewhere. */ onDone: (text: string, key: boolean) => void }) {
  const t = useT();
  // Enter closes the field, which then loses the focus: once is enough.
  const closed = useRef(false);
  const close = (text: string, key: boolean) => {
    if (closed.current) return;
    closed.current = true;
    onDone(text.trim().slice(0, 60), key);
  };
  return (
    <input
      autoFocus
      aria-label={t("Label text")}
      maxLength={60}
      placeholder={t("Type, then Enter")}
      onKeyDown={(e) => {
        if (e.key === "Enter") close(e.currentTarget.value, true);
        if (e.key === "Escape") close("", true);
        if (e.key === "Enter" || e.key === "Escape") e.preventDefault();
        e.stopPropagation();
      }}
      onBlur={(e) => close(e.currentTarget.value, false)}
      className="absolute z-[34] h-8 w-56 -translate-y-1/2 rounded-[var(--radius-control)] border border-line-strong bg-surface-1/95 px-2 text-[0.875rem] font-semibold outline-none"
      style={{ left: at.x, top: at.y, color }}
    />
  );
}
