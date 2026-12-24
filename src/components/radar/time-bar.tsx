"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import type { StormMarkKind } from "@/lib/map-marks";
import type { RadarFrame } from "@/lib/radar/frames";
import type { NowcastGap } from "@/lib/radar/nowcast-view";
import { SPEEDS, type Speed } from "@/lib/radar/playback";
import { frameAt, layoutBar, placeLabels, warningSpan, xOf, type AxisLabel, type BarPartKind, type TimeBar } from "@/lib/radar/time-bar";
import { cn } from "@/lib/utils";
import { clockIn, fmtIn } from "@/lib/weather/view";
import { MarkGlyph } from "../map/layers/mark-icons";
import { onRovingKey } from "../ui/roving";
import { useLoop } from "./loop-context";
import { frameTimeLabel, noTimeLabel } from "./radar-timeline";

/** A storm's arrival, marked in the hour ahead. Our estimate. */
export interface BarArrival {
  id: string;
  at: number;
  kind: StormMarkKind;
}
/** The warning that leads: a line under the bar from when it was sent, or begins, to its end. */
export interface BarWarning {
  from: number;
  until: number;
  level: "red" | "orange";
}

/**
 * Everything in the bar is measured in `--u`, a CSS pixel that grows with the browser's text size, but only by a
 * third: at 200% text the bar stays usable and the map keeps its room.
 */
export const BAR_UNIT = "[--u:min(0.0625rem,1.35px)]";

const bareTime = (at: number, zone: string | undefined, t: Translator) => fmtIn(zone, { hour: "numeric", minute: "2-digit" }, t.locale).format(at);
/** "7:15 PM" as "7:15", where the next label says which half of the day it is. */
const noHalf = (s: string) => s.replace(/\s*[ap]\.?\s?m\.?$/i, "");
/** Whole hours without their minutes: "11 PM". */
const roundTime = (at: number, zone: string | undefined, t: Translator) => {
  const s = bareTime(at, zone, t);
  return /[ap]\.?\s?m\.?$/i.test(s) ? s.replace(/:00(?=\s)/, "") : s;
};

/** "8 min ago", "In 1 h 30 min". */
export function agoLabel(time: number, now: number, t: Translator) {
  const m = Math.round((now - time) / 60_000);
  if (m < -1) {
    const ahead = -m;
    if (ahead < 60) return t("In {n} min", { n: ahead });
    return ahead % 60 ? t("In {h} h {m} min", { h: Math.floor(ahead / 60), m: ahead % 60 }) : t("In {h} h", { h: Math.floor(ahead / 60) });
  }
  return m <= 0 ? t("Now") : m < 60 ? t("{n} min ago", { n: m }) : t("{h} h {m} min ago", { h: Math.floor(m / 60), m: m % 60 });
}

/* ---------- the buttons ---------- */

export function PlayButton({ loop, className, iconClass = "size-[calc(24*var(--u))]" }: { loop: RadarLoop; className?: string; iconClass?: string }) {
  const t = useT();
  const Icon = loop.playing ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={loop.playing ? t("Pause radar loop") : t("Play radar loop")}
      title={loop.playing ? t("Pause radar loop") : t("Play radar loop")}
      onClick={loop.toggle}
      disabled={loop.frames.length < 2}
      className={cn("grid shrink-0 place-items-center rounded-[max(10px,var(--radius-control))] bg-ink text-canvas transition-opacity hover:opacity-90 disabled:opacity-40", className)}
    >
      <Icon className={iconClass} strokeWidth={2.2} aria-hidden />
    </button>
  );
}

function StepButton({ loop, by }: { loop: RadarLoop; by: 1 | -1 }) {
  const t = useT();
  const Icon = by < 0 ? ChevronLeft : ChevronRight;
  const label = t(by < 0 ? "Previous frame" : "Next frame");
  return (
    <button type="button" aria-label={label} title={label} onClick={() => loop.step(by)} className="grid h-[calc(44*var(--u))] w-[calc(34*var(--u))] shrink-0 place-items-center rounded-[var(--radius-control)] text-ink transition-colors hover:bg-surface-2 pointer-coarse:w-11">
      <Icon className="size-[calc(22*var(--u))]" aria-hidden />
    </button>
  );
}

const SpeedRow = memo(function SpeedRow({ speed, onSpeed, className }: { speed: Speed; onSpeed: (s: Speed) => void; className?: string }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("Loop speed")} onKeyDown={(e) => onRovingKey(e, "radio")} className={cn("flex text-[calc(13*var(--u))] font-medium text-ink-2", className)}>
      {SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={s === speed}
          tabIndex={s === speed ? 0 : -1}
          onClick={() => onSpeed(s)}
          className={cn("h-[calc(30*var(--u))] rounded-[6px] px-[calc(9*var(--u))] tabular transition-colors hover:text-ink pointer-coarse:h-11 pointer-coarse:min-w-11", s === speed && "bg-surface-3 font-[650] text-ink forced-colors:underline")}
        >
          {s}×
        </button>
      ))}
    </div>
  );
});

/** One button for all speeds, where there's no room for four. */
export const SpeedButton = memo(function SpeedButton({ speed, onSpeed, className }: { speed: Speed; onSpeed: (s: Speed) => void; className?: string }) {
  const t = useT();
  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
  return (
    <button type="button" onClick={() => onSpeed(next)} aria-label={t("Loop speed {speed}×, change to {next}×", { speed, next })} title={t("Loop speed")} className={cn("tabular", className)}>
      {speed}×
    </button>
  );
});

/* ---------- which frame ---------- */

/** What the frame is, under or beside its time: how old a scan is, its day in the archive, or that it wasn't observed. */
function frameNote(loop: RadarLoop, now: number, t: Translator, archived: boolean, zone: string | undefined): string {
  const f = loop.frames[loop.index];
  if (!f) return "";
  if (archived) return fmtIn(zone, { month: "short", day: "numeric", year: "numeric" }, t.locale).format(f.time);
  if (f.nowcast) return t("our estimate");
  if (f.forecast) return t("HRRR model");
  return agoLabel(f.time, now, t);
}

/** The zone's name when the place's clock isn't the device's, like at every other time: "HST", or "GMT-3:30". */
const zoneName = (at: number, zone: string | undefined, t: Translator) => clockIn(zone, at, t.locale).slice(bareTime(at, zone, t).length).trim();
/** Longer names than this don't fit beside a phone's large time. */
const LONG_ZONE = 4;

/** The current frame's time, large, in the place's zone. Yellow for our estimate, like every estimated time. */
function FrameTime({ loop, timeZone, bare = false, className }: { loop: RadarLoop; timeZone?: string; /** Without a zone that's as long as an offset: it stands in the line below. */ bare?: boolean; className?: string }) {
  const t = useT();
  const f = loop.frames[loop.index];
  if (!f) return <span className={cn("text-ink", className)}>{noTimeLabel(loop, t)}</span>;
  const time = bareTime(f.time, timeZone, t);
  const named = zoneName(f.time, timeZone, t);
  const zone = bare && named.length > LONG_ZONE ? "" : named;
  return (
    <span className={cn("whitespace-nowrap tabular", f.nowcast ? "text-est" : "text-ink", className)}>
      {f.approximate && !f.forecast ? "~" : ""}
      {time}
      {zone && <small className="ml-1 text-[0.62em] font-medium tracking-normal text-ink-2">{zone}</small>}
    </span>
  );
}

/* ---------- the bar itself ---------- */

type Size = "wide" | "phone" | "row";
/** In units (--u): the bar's height, the frames' top and height, the names' and labels' baselines' tops, the model blocks' height. */
const GEOMETRY: Record<Size, { h: number; top: number; fh: number; name: number; axis: number; model: number; over: number }> = {
  wide: { h: 107, top: 32, fh: 24, name: 3, axis: 75, model: 12, over: 5 },
  phone: { h: 76, top: 24, fh: 20, name: 0, axis: 57, model: 10, over: 4 },
  row: { h: 60, top: 19, fh: 15, name: 0, axis: 43, model: 9, over: 3 },
};
const u = (n: number) => `calc(${n} * var(--u))`;
/** Below the names. A browser set to enlarge only the text makes their line taller than its 16 units: all of this then moves down by that much. */
const GROW = "[--grow:max(0px,1lh_-_16*var(--u))]";
const below = (n: number, times = 1) => `calc(${n} * var(--u) + ${times} * var(--grow))`;
const pc = (x: number) => `${(x * 100).toFixed(3)}%`;

const NAMES: Record<BarPartKind, readonly [string, string]> = {
  scans: ["Radar scans", "Scans"],
  estimate: ["Next hour, our estimate", "Our estimate"],
  model: ["HRRR forecast model", "Model"],
};

/** What stands in our estimate's place when there is none: an empty hour would pass for a dry one. */
const GAPS: Record<NowcastGap, string> = {
  dry: "No rain to follow",
  few: "Too little rain to follow",
  failed: "It couldn't be worked out",
  none: "No estimate here",
  blind: "No radar here",
};

/** How wide a text is in a font, in em, at the weight of the bar's bolder words. Undefined where text can't be measured. */
function measurer(font: string) {
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return undefined;
  g.font = `600 100px ${font}`;
  const widths = new Map<string, number>();
  return (text: string) => {
    const known = widths.get(text);
    if (known !== undefined) return known;
    const w = g.measureText(text).width / 100;
    widths.set(text, w);
    return w;
  };
}

/** The labels' box in em of their text, and how wide words are in it: what fits is known before it's drawn. */
function useLabelRoom() {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ em: number; font: string; measure?: (text: string) => number }>({ em: 0, font: "" });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = (anew: boolean) => {
      const css = getComputedStyle(el);
      const em = Math.round((el.clientWidth / (parseFloat(css.fontSize) || 13)) * 10) / 10;
      const font = css.fontFamily;
      setRoom((was) => (anew || was.font !== font ? { em, font, measure: measurer(font) } : was.em === em ? was : { ...was, em }));
    };
    const ro = new ResizeObserver(() => look(false));
    ro.observe(el);
    // Words measured before the font came have the other font's widths.
    const late = () => look(true);
    document.fonts.addEventListener("loadingdone", late);
    return () => {
      ro.disconnect();
      document.fonts.removeEventListener("loadingdone", late);
    };
  }, []);
  return [ref, room] as const;
}

/** The colours of the warning's line and words: the slab's own hue, light enough for the frame. */
const WARN = { red: "[--w:var(--bar-warn)] [--w-ink:var(--bar-warn-ink)]", orange: "[--w:var(--bar-urgent)] [--w-ink:var(--bar-urgent-ink)]" } as const;

/** Everything on the bar that stays the same from one frame to the next. */
const Around = memo(function Around({ bar, frames, size, now, timeZone, arrivals, warning, loading, gap }: { bar: TimeBar; /** Why there's no estimate, in words. */ gap: string | null; frames: readonly RadarFrame[]; size: Size; now: number; timeZone?: string; arrivals: readonly BarArrival[]; warning: BarWarning | null; loading: string | null }) {
  const t = useT();
  const g = GEOMETRY[size];
  const [ref, { em, measure }] = useLabelRoom();
  const nowX = xOf(bar, now);
  const span = warning && warningSpan(bar, warning.from, warning.until);
  const labels = useMemo(() => {
    const out: AxisLabel[] = [];
    const time = (at: number) => [bareTime(at, timeZone, t), noHalf(bareTime(at, timeZone, t))];
    const cells = (kind: BarPartKind) => bar.cells.filter((c) => c.kind === kind);
    const scans = cells("scans");
    const model = cells("model");
    if (nowX != null) out.push({ key: "now", x: nowX, texts: [t("Now {time}", { time: noHalf(bareTime(now, timeZone, t)) }), t("Now")], align: "middle" });
    if (span && warning) {
      const until = noHalf(bareTime(warning.until, timeZone, t));
      out.push(
        span.open
          ? { key: "ends", x: span.x1, texts: [t("Warning until {time}", { time: until }), t("Until {time}", { time: until })], align: "end" }
          : { key: "ends", x: span.x1, texts: [t("{time} warning ends", { time: until }), t("{time} ends", { time: until })], align: "start" },
      );
    }
    const at = (i: number) => frames[i]!.time;
    if (scans.length) out.push({ key: "first", x: scans[0]!.x0, texts: time(at(scans[0]!.i)), align: "start" });
    if (model.length) {
      out.push({ key: "model", x: model[0]!.x0, texts: [noHalf(bareTime(at(model[0]!.i), timeZone, t))], align: "start" });
      if (model.length > 1) out.push({ key: "end", x: model.at(-1)!.x1, texts: [roundTime(at(model.at(-1)!.i), timeZone, t)], align: "end" });
      const mid = model[model.length >> 1]!;
      if (model.length > 4) out.push({ key: "model-mid", x: (mid.x0 + mid.x1) / 2, texts: [roundTime(at(mid.i), timeZone, t)], align: "middle" });
    }
    if (nowX == null && scans.length > 1) out.push({ key: "last", x: scans.at(-1)!.x1, texts: time(at(scans.at(-1)!.i)), align: "end" });
    if (size !== "phone" && scans.length > 4) {
      const mid = scans[Math.round(scans.length * 0.55)]!;
      out.push({ key: "scan-mid", x: (mid.x0 + mid.x1) / 2, texts: [noHalf(bareTime(at(mid.i), timeZone, t))], align: "middle" });
    }
    return placeLabels(out, em, measure);
  }, [bar, frames, em, measure, now, nowX, span, warning, timeZone, t, size]);

  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0", warning && WARN[warning.level])}>
      {bar.parts.map((p, i) => {
        const room = (bar.parts[i + 1]?.x0 ?? 1) - p.x0;
        const [long, short] = NAMES[p.kind].map((n) => t(n)) as [string, string];
        const fits = (s: string) => (measure?.(s) ?? s.length * 0.56) + 0.4 < room * em;
        const name = size !== "phone" && fits(long) ? long : short;
        return (
          <span key={p.kind} className="absolute truncate font-semibold text-ink" style={{ left: pc(p.x0), width: pc(room), top: u(g.name) }}>
            {name}
            {p.kind === "scans" && loading && fits(`${name}   ${loading}`) && <span className="ml-2 font-normal text-ink-2 tabular">{loading}</span>}
          </span>
        );
      })}
      {bar.hour && gap && (
        <span
          className="absolute flex items-center justify-end overflow-hidden rounded-[3px] border border-dashed border-ink-2/70 px-[0.4em] whitespace-nowrap text-ink-2"
          // Smaller where there's little room, down to 70%.
          style={{ left: pc(bar.hour.x0), width: pc(bar.hour.x1 - bar.hour.x0), top: below(g.top), height: u(g.fh), fontSize: `${Math.max(0.7, Math.min(1, ((bar.hour.x1 - bar.hour.x0) * em) / ((measure?.(gap) ?? gap.length * 0.56) + 1))).toFixed(2)}em` }}
        >
          {gap}
        </span>
      )}
      {bar.hour &&
        !gap &&
        Array.from({ length: 6 }, (_, k) => {
          const w = (bar.hour!.x1 - bar.hour!.x0) / 6;
          return <span key={k} className="absolute rounded-[3px] border border-dashed border-ink-2/70 bg-surface-3" style={{ left: `calc(${pc(bar.hour!.x0 + k * w)} + 1.5px)`, width: `calc(${pc(w)} - 3px)`, top: below(g.top), height: u(g.fh) }} />;
        })}
      {span && (
        <span className="absolute h-1 bg-(--w)" style={{ left: pc(span.x0), width: pc(span.x1 - span.x0), top: below(g.top + g.fh + 7) }}>
          {!span.open && <span className="absolute -top-[3px] right-0 h-2.5 w-[3px] bg-inherit" />}
        </span>
      )}
      {arrivals.map((a) => {
        const x = xOf(bar, a.at);
        // On the frames of our estimate only: over the model's hours it would claim a precision it doesn't have.
        if (x == null || !bar.parts.some((p) => p.kind === "estimate" && x >= p.x0 && x <= p.x1)) return null;
        const s = size === "wide" ? 18 : size === "phone" ? 15 : 13;
        return <MarkGlyph key={a.id} id={a.kind} size={s} className="absolute z-[2] -translate-x-1/2 -translate-y-1/2 text-est" style={{ left: pc(x), top: below(g.top + g.fh / 2) }} />;
      })}
      {nowX != null && <span className="absolute z-[1] w-0.5 -translate-x-1/2 bg-ink" style={{ left: pc(nowX), top: below(g.top - 9), height: u(g.fh + 21) }} />}
      <div ref={ref} className="absolute inset-x-0 h-4 tabular" style={{ top: below(g.axis) }}>
        {labels.map((l) => (
          <span
            key={l.key}
            className={cn(
              "absolute whitespace-nowrap",
              l.key === "now" ? "font-bold text-ink" : l.key === "ends" ? "font-semibold text-(--w-ink)" : "font-medium text-ink-2",
            )}
            style={{ left: pc(l.left) }}
          >
            {l.text}
          </span>
        ))}
      </div>
    </div>
  );
});

/** What each kind of frame looks like: observed scans are solid, our estimate is dashed, the model is hollow. */
function blockClass(kind: BarPartKind, ready: boolean): string {
  if (kind === "scans") return ready ? "rounded-[1.5px] bg-(--bar-scan) group-hover:bg-ink forced-colors:bg-[CanvasText]" : "rounded-[1.5px] border border-ink-2/50 group-hover:border-ink-2";
  if (kind === "estimate") return cn("rounded-[3px] border border-dashed group-hover:border-ink", ready ? "border-ink-2/80 bg-surface-3" : "border-ink-2/45");
  return cn("rounded-[1.5px] border group-hover:border-ink", ready ? "border-ink-2/80" : "border-ink-2/40");
}

/**
 * The bar: drag across it or press a frame; the arrow keys, Home and End move it. The scans and the model's frames
 * (and our estimate's, when "Future radar" is on) are the ones that play.
 */
export function TimeScale({ size, now, timeZone, arrivals, warning, className }: { size: Size; now: number; timeZone?: string; arrivals: readonly BarArrival[]; warning: BarWarning | null; className?: string }) {
  const t = useT();
  const { loop } = useLoop();
  const { frames, index } = loop;
  const n = frames.length;
  const g = GEOMETRY[size];
  const newest = loop.liveCount > 0 ? frames[loop.liveCount - 1]?.time : undefined;
  // The next hour is drawn even without frames to play when something happens in it.
  const gap = loop.gap && t(GAPS[loop.gap]);
  const hour = newest != null && (!!gap || arrivals.some((a) => a.at > newest && a.at <= newest + 3_600_000) || (!!warning && warning.until > newest && warning.from <= now));
  const bar = useMemo(() => layoutBar(frames, { hour }), [frames, hour]);
  const frame = frames[index];
  const timeLabel = frameTimeLabel(loop, timeZone, t) ?? noTimeLabel(loop, t);
  const loading = !loop.offline && n > 0 && loop.buffered < n ? t("Buffering {done}/{total}", { done: loop.buffered, total: n }) : null;

  /** `press`: also onto the frame that's showing, which stops the loop there. */
  const scrubTo = (e: React.PointerEvent<HTMLDivElement>, press = false) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const i = frameAt(bar, (e.clientX - r.left) / r.width);
    if (i != null && (press || i !== index)) loop.setIndex(i);
  };
  // The part people can press is 44 px high, more than the blocks.
  const pad = Math.max(0, (44 - g.fh) / 2);
  const top = Math.max(0, g.top - pad);

  return (
    <div data-chrome className={cn("relative", size === "row" ? "text-[calc(12*var(--u))]" : "text-[calc(13*var(--u))]", "leading-[calc(16*var(--u))]", GROW, className)} style={{ height: below(g.h, 2) }}>
      {n > 0 ? (
        <Around bar={bar} frames={frames} size={size} now={now} timeZone={timeZone} arrivals={arrivals} warning={warning} loading={loading} gap={gap} />
      ) : (
        <span aria-hidden className={cn("absolute inset-x-0 flex items-center rounded-[2px] bg-surface-3 px-[0.5em] text-ink", loop.isLoading && "animate-pulse")} style={{ top: below(g.top), height: u(g.fh) }}>
          {loop.unavailable === "nowhere" && t("No radar here")}
        </span>
      )}
      {gap && <span className="sr-only">{`${t("Our estimate")}: ${gap}`}</span>}
      <div
        className="absolute inset-x-0 cursor-pointer touch-none rounded-[4px] select-none"
        style={{ top: below(top), height: u(g.top + g.fh + pad - top) }}
        role="slider"
        aria-label={t("Radar frame")}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={index + 1}
        aria-valuetext={frame ? `${timeLabel}, ${agoLabel(frame.time, now, t)}` : timeLabel}
        tabIndex={0}
        onKeyDown={(e) => {
          let handled = true;
          if (e.key === "ArrowLeft") loop.step(-1);
          else if (e.key === "ArrowRight") loop.step(1);
          else if (e.key === "Home" && n > 0) loop.setIndex(0);
          else if (e.key === "End" && n > 0) loop.setIndex(n - 1);
          else handled = false;
          // Don't let the page-level arrow hotkeys step a second time.
          if (handled) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onPointerDown={(e) => {
          if (n === 0 || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubTo(e, true);
        }}
        onPointerMove={(e) => {
          if (n > 0 && e.currentTarget.hasPointerCapture(e.pointerId)) scrubTo(e);
        }}
      >
        {bar.cells.map((c) => {
          const f = frames[c.i]!;
          const current = c.i === index;
          const h = current ? g.fh + 2 * g.over : c.kind === "model" ? g.model : g.fh;
          return (
            <span
              key={f.id}
              className="group absolute inset-y-0"
              style={{ left: pc(c.x0), width: pc(c.x1 - c.x0) }}
            >
              <span
                aria-hidden
                className={cn("absolute -translate-y-1/2", c.kind === "scans" || current ? "inset-x-[min(1.25px,12%)]" : "inset-x-[min(1.5px,14%)]", current ? "rounded-[2.5px] bg-ink forced-colors:bg-[Highlight]" : blockClass(c.kind, !!loop.ready[c.i]))}
                style={{ top: u(g.top + g.fh / 2 - top), height: u(h) }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

export interface TimeBarProps {
  speed: Speed;
  onSpeed: (s: Speed) => void;
  now: number;
  timeZone?: string;
  arrivals: readonly BarArrival[];
  warning: BarWarning | null;
  /** Looking back at a past date: the frame's day stands where its age would. */
  archived: boolean;
}

/** Desktop: across the bottom of the page. The buttons stand under the column, the bar under the map. */
export function DesktopTimeBar({ columnWidth, speed, onSpeed, now, timeZone, arrivals, warning, archived }: TimeBarProps & { /** Null while the column is hidden. */ columnWidth: string | null }) {
  const t = useT();
  const { loop } = useLoop();
  return (
    <div data-chrome className={cn("on-frame relative z-20 flex shrink-0 border-t border-line", BAR_UNIT)}>
      {/* "20.6em" is 330 px at the usual text size, and grows with everything in here. Four speeds for a finger need 358 px. */}
      <div className={cn("@container shrink-0 text-[calc(16*var(--u))]", !columnWidth && "w-[calc(340*var(--u))]")} style={columnWidth ? { width: columnWidth } : undefined}>
        <div className="flex h-full items-center gap-[calc(6*var(--u))] pl-[18px]">
          <StepButton loop={loop} by={-1} />
          <PlayButton loop={loop} className="size-[calc(52*var(--u))]" />
          <StepButton loop={loop} by={1} />
          <div className="ml-[calc(10*var(--u))] min-w-0 flex-1 text-[calc(13.5*var(--u))] leading-[calc(18*var(--u))] text-ink-2 @max-[20.6em]:ml-1">
            <p className="flex items-baseline gap-[calc(8*var(--u))] overflow-hidden whitespace-nowrap">
              <FrameTime loop={loop} timeZone={timeZone} className="text-[calc(21*var(--u))] leading-[calc(25*var(--u))] font-bold tracking-[-0.015em] @max-[20.6em]:text-[min(calc(21*var(--u)),23px)] @max-[20.6em]:whitespace-normal" />
              <span className="truncate tabular @max-[20.6em]:hidden pointer-coarse:@max-[22.4em]:hidden">{frameNote(loop, now, t, archived, timeZone)}</span>
            </p>
            <SpeedRow speed={speed} onSpeed={onSpeed} className="mt-[calc(5*var(--u))] ml-[calc(-9*var(--u))] @max-[20.6em]:hidden pointer-coarse:@max-[22.4em]:hidden" />
            <p className="hidden items-center gap-2 @max-[20.6em]:flex pointer-coarse:@max-[22.4em]:flex">
              <SpeedButton speed={speed} onSpeed={onSpeed} className="h-[calc(32*var(--u))] shrink-0 rounded-[var(--radius-control)] bg-surface-3 px-[calc(8*var(--u))] font-[650] text-ink pointer-coarse:h-11 pointer-coarse:min-w-11" />
              <span className="truncate tabular">{frameNote(loop, now, t, archived, timeZone)}</span>
            </p>
          </div>
        </div>
      </div>
      <TimeScale size="wide" now={now} timeZone={timeZone} arrivals={arrivals} warning={warning} className="mr-6 min-w-0 flex-1" />
    </div>
  );
}

const GHOST =
  "inline-flex h-[calc(44*var(--u))] shrink-0 items-center justify-center gap-[7px] rounded-[max(9px,var(--radius-control))] border border-line-strong px-[calc(10*var(--u))] text-[calc(14*var(--u))] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-surface-2 aria-expanded:bg-surface-3 min-w-[calc(44*var(--u))]";

/** Phones: under the map and its scale strip. `row` is a phone on its side: everything in one line. */
export function PhoneTimeBar({ speed, onSpeed, now, timeZone, arrivals, warning, archived, source, scale, tools, row = false }: TimeBarProps & { source?: string; /** The colour scale: a strip above, or inside the row. */ scale: React.ReactNode; /** The Key and Tools buttons. */ tools: { key: React.ReactNode; menu: React.ReactNode }; row?: boolean }) {
  const t = useT();
  const { loop } = useLoop();
  // With no frame there's nothing it could be the source of.
  const frame = loop.frames[loop.index];
  const from = frame && !frame.forecast ? (source ?? loop.sourceLabel) : null;
  const time = (
    <p className={cn("min-w-[calc(80*var(--u))] flex-1 text-[calc(13*var(--u))] leading-[calc(17*var(--u))] text-ink-2 tabular", row && "w-auto min-w-[calc(128*var(--u))] flex-none")}>
      <FrameTime loop={loop} timeZone={timeZone} bare className="block truncate text-[calc(18.5*var(--u))] leading-[calc(22*var(--u))] font-bold tracking-[-0.01em]" />
      {/* Beside the scale only the time sets the width, so the bar doesn't shift while the loop plays. */}
      <span className={cn("block truncate", row && "w-0 min-w-full")}>
        {frame && zoneName(frame.time, timeZone, t).length > LONG_ZONE && `${zoneName(frame.time, timeZone, t)}, `}
        {frameNote(loop, now, t, archived, timeZone)}
        {/* The radar's name where there's room for all of it. */}
        {from && <span className={cn(!row && "max-[379px]:hidden")}>, {from}</span>}
      </span>
    </p>
  );
  const play = <PlayButton loop={loop} className="size-[calc(44*var(--u))]" iconClass="size-[calc(21*var(--u))]" />;
  const speedButton = <SpeedButton speed={speed} onSpeed={onSpeed} className={cn(GHOST, "min-w-[calc(44*var(--u))] px-1")} />;
  if (row) {
    return (
      <div data-chrome className={cn("on-frame relative z-20 flex shrink-0 items-center gap-2.5 border-t border-line px-3", BAR_UNIT)}>
        {play}
        {time}
        <TimeScale size="row" now={now} timeZone={timeZone} arrivals={arrivals} warning={warning} className="min-w-0 flex-1" />
        {tools.key}
        {speedButton}
        {tools.menu}
      </div>
    );
  }
  return (
    <div data-chrome className={cn("on-frame relative shrink-0 border-t border-line px-3 pb-1", BAR_UNIT)}>
      <div className="pt-2.5">{scale}</div>
      <div className="flex min-h-[calc(54*var(--u))] flex-wrap items-center gap-2 max-[379px]:gap-1.5 py-[calc(5*var(--u))]">
        {play}
        {time}
        {tools.key}
        {speedButton}
        {tools.menu}
      </div>
      <TimeScale size="phone" now={now} timeZone={timeZone} arrivals={arrivals} warning={warning} />
    </div>
  );
}
export { GHOST as GHOST_BUTTON };
