"use client";

import type { PlaceZone } from "@/lib/clock";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { useCanDraw } from "@/lib/map/can-draw";
import type { RadarFrame } from "@/lib/radar/frames";
import type { NowcastGap } from "@/lib/radar/nowcast-view";
import { SPEEDS, type Speed } from "@/lib/radar/playback";
import { frameAt, frameNow, layoutBar, placeLabels, xOf, type AxisLabel, type BarPart, type BarPartKind, type TimeBar } from "@/lib/radar/time-bar";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { clockIn, fmtIn } from "@/lib/weather/view";
import { frameOnScreen, useOwnMap, type OwnMap } from "@/store/own-map-store";
import { onRovingKey } from "../ui/roving";
import { useLoop } from "./loop-context";
import { useRadarSilent } from "./reading-line";
import { noTimeLabel } from "./radar-timeline";

/**
 * Everything in the bar is measured in `--u`, a CSS pixel that grows with the browser's text size, but only by a
 * third: at 200% text the bar stays usable and the map keeps its room.
 */
export const BAR_UNIT = "[--u:min(0.0625rem,1.35px)]";

const bareTime = (at: number, zone: PlaceZone, t: Translator) => fmtIn(zone, { hour: "numeric", minute: "2-digit" }, t.locale).format(at);
/** "7:15 PM" as "7:15", where the next label says which half of the day it is. */
const noHalf = (s: string) => s.replace(/\s*[ap]\.?\s?m\.?$/i, "");
/** Whole hours without their minutes: "11 PM". */
const roundTime = (at: number, zone: PlaceZone, t: Translator) => {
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
      disabled={!useCanDraw() || loop.frames.length < 2}
      className={cn("grid shrink-0 place-items-center rounded-[max(10px,var(--radius-control))] bg-ink text-canvas transition-opacity hover:opacity-90 disabled:opacity-40", className)}
    >
      <Icon className={iconClass} strokeWidth={2.2} aria-hidden />
    </button>
  );
}

function StepButton({ loop, by, className }: { loop: RadarLoop; by: 1 | -1; className?: string }) {
  const t = useT();
  const Icon = by < 0 ? ChevronLeft : ChevronRight;
  const label = t(by < 0 ? "Previous frame" : "Next frame");
  return (
    <button type="button" aria-label={label} title={label} onClick={() => loop.step(by)} className={cn("grid h-[calc(44*var(--u))] w-[calc(34*var(--u))] shrink-0 place-items-center rounded-[var(--radius-control)] text-ink transition-colors hover:bg-surface-2 pointer-coarse:w-11", className)}>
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

/** How old a frame on screen is, by the right time where our own map knows it. */
const ageOnScreen = (f: RadarFrame, now: number, own: OwnMap, t: Translator) => agoLabel(frameOnScreen(f, own).time, own.state === "shown" ? now + own.clock : now, t);

/** What the frame is, under or beside its time: how old a scan is, its day in the archive, or that it wasn't observed. */
function frameNote(loop: RadarLoop, now: number, own: OwnMap, t: Translator, archived: boolean, zone: PlaceZone, /** A phone has no room for the model's name beside its hour. */ from = "forecast, HRRR from {time}"): string {
  const f = loop.frames[loop.index];
  if (!f) return "";
  if (archived) return fmtIn(zone, { month: "short", day: "numeric", year: "numeric" }, t.locale).format(f.time);
  if (f.nowcast) return t("our estimate");
  if (f.forecast) return t(f.run ? from : "forecast, HRRR", { time: roundTime(f.run!, zone, t) });
  return ageOnScreen(f, now, own, t);
}

/** The current frame's time, large, in the place's zone. Yellow for our estimate, like every estimated time. */
function FrameTime({ loop, timeZone, className }: { loop: RadarLoop; timeZone?: PlaceZone; className?: string }) {
  const t = useT();
  const own = useOwnMap();
  const frame = loop.frames[loop.index];
  if (!frame) return <span className={cn("text-ink", className)}>{noTimeLabel(loop, t)}</span>;
  const f = frameOnScreen(frame, own);
  const time = bareTime(f.time, timeZone, t);
  // Named when the place's clock isn't the device's, like every other time.
  const zone = clockIn(timeZone, f.time, t.locale).slice(time.length).trim();
  return (
    <span className={cn("whitespace-nowrap tabular", f.nowcast ? "text-est" : "text-ink", className)}>
      {f.approximate && !f.forecast ? "~" : ""}
      {time}
      {zone && <small className="ml-1 text-[0.62em] font-medium tracking-normal text-ink-2">{zone}</small>}
    </span>
  );
}

/* ---------- the bar itself ---------- */

/** `slim`: a phone's bar beside the play button, without the forecast; `phone`: all of it, once "More" is open. */
type Size = "wide" | "phone" | "row" | "slim";
const HOUR_MS = 3_600_000;
/** So near to "Now", in px to each side, a pointer is on the newest scan. */
const HOLD_MOUSE = 8;
const HOLD_FINGER = 16;
/** In units (--u): the bar's height, the names' top, the track's top and height, the labels' top, the knob's size. */
const GEOMETRY: Record<Size, { h: number; name: number; top: number; fh: number; axis: number; knob: number }> = {
  wide: { h: 96, name: 12, top: 38, fh: 14, axis: 62, knob: 24 },
  phone: { h: 78, name: 0, top: 37, fh: 12, axis: 58, knob: 22 },
  row: { h: 60, name: 2, top: 25, fh: 10, axis: 42, knob: 18 },
  slim: { h: 56, name: 0, top: 23, fh: 12, axis: 41, knob: 22 },
};
const u = (n: number) => `calc(${n} * var(--u))`;
/** Below the names. A browser set to enlarge only the text makes their line taller than its 16 units: all of this then moves down by that much. */
const GROW = "[--grow:max(0px,1lh_-_16*var(--u))]";
const below = (n: number, times = 1) => `calc(${n} * var(--u) + ${times} * var(--grow))`;
const pc = (x: number) => `${(x * 100).toFixed(3)}%`;

/** When each part of the bar is, and how anyone knows: what was seen, what we work out from it, what a model says. */
const NAMES: Record<BarPartKind, { when: string; what: string }> = {
  scans: { when: "Past", what: "seen by radar" },
  estimate: { when: "Next hour", what: "our estimate" },
  model: { when: "Later", what: "forecast" },
};
/** The same on a slim bar, under the part itself. */
const SLIM: Record<BarPartKind, readonly string[]> = { scans: ["Seen by radar", "Radar"], estimate: ["Our estimate", "Estimate"], model: ["Forecast"] };

/** What stands in our estimate's place when there is none: an empty hour would pass for a dry one. */
const GAPS: Record<NowcastGap, readonly string[]> = {
  dry: ["No rain to follow"],
  few: ["Too little rain to follow", "Too little rain"],
  failed: ["It couldn't be worked out", "Not worked out"],
  none: ["No estimate here", "No estimate"],
  blind: ["No radar here"],
};

/** And in the forecast's place, for the same reason. */
const NO_MODEL = ["The forecast isn't there right now", "Not there right now", "Not there"] as const;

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

/** Solid is seen, dashed is our estimate, an outline is a forecast: also without colours. A frame that isn't loaded yet is fainter. */
const PART: Record<BarPartKind, { box: string; ready: string; waiting: string }> = {
  scans: { box: "", ready: "bg-(--bar-scan) forced-colors:bg-[CanvasText]", waiting: "bg-(--bar-scan)/40" },
  estimate: { box: "border-2 border-dashed border-est/80", ready: "bg-est/20", waiting: "" },
  model: { box: "border border-ink-2/60", ready: "bg-surface-3", waiting: "" },
};
const CORNERS = (parts: readonly BarPart[], i: number) => cn(i === 0 && "rounded-l-full", i === parts.length - 1 && "rounded-r-full");

/** Everything on the bar that stays the same from one frame to the next. */
const Around = memo(function Around({ bar, frames, size, now, timeZone, loading, gap, missing, onNow }: { /** A press on the word "Now". */ onNow: () => void; bar: TimeBar; frames: readonly RadarFrame[]; size: Size; now: number; timeZone?: PlaceZone; loading: string | null; /** Why there is no estimate, the longest first. */ gap: readonly string[] | null; /** The forecast has no frames, and none are coming. */ missing: boolean }) {
  const t = useT();
  const g = GEOMETRY[size];
  const slim = size === "slim";
  const [ref, { em, measure }] = useLabelRoom();
  const nowX = xOf(bar, now);
  const noModel = useMemo(() => missing && NO_MODEL.map((w) => t(w)), [missing, t]);
  const labels = useMemo(() => {
    const out: AxisLabel[] = [];
    const time = (at: number) => [bareTime(at, timeZone, t), noHalf(bareTime(at, timeZone, t))];
    if (slim) {
      // Why there's no estimate comes first: an empty hour without it would pass for a dry one.
      const hour = bar.parts.find((p) => p.kind === "estimate");
      if (hour && gap) out.push({ key: "gap", x: hour.x1, texts: gap, align: "end" });
      if (noModel) out.push({ key: "no-model", x: 1, texts: noModel, align: "end" });
      if (nowX != null) out.push({ key: "now", x: nowX, texts: [t("Now")], align: "middle" });
      bar.parts.forEach((p, i) => p !== (gap && hour) && !(noModel && p.kind === "model") && out.push({ key: p.kind, x: i ? p.x1 : p.x0, texts: SLIM[p.kind].map((n) => t(n)), align: i ? "end" : "start" }));
      return placeLabels(out, em, measure);
    }
    // The start and the end of each part, on one clock from left to right.
    const last = (kind: BarPartKind) => bar.cells.findLast((c) => c.kind === kind);
    const [scan, estimate, model] = [last("scans"), last("estimate"), last("model")];
    if (nowX != null) out.push({ key: "now", x: nowX, texts: [t("Now {time}", { time: noHalf(bareTime(now, timeZone, t)) }), t("Now")], align: "middle" });
    if (scan) out.push({ key: "first", x: 0, texts: time(frames[bar.cells[0]!.i]!.time), align: "start" });
    if (model) out.push({ key: "end", x: 1, texts: [roundTime(frames[model.i]!.time, timeZone, t)], align: "end" });
    if (estimate) out.push({ key: "hour", x: estimate.x1, texts: time(frames[estimate.i]!.time), align: "end" });
    if (nowX == null && scan && bar.cells.length > 1) out.push({ key: "last", x: scan.x1, texts: time(frames[scan.i]!.time), align: "end" });
    return placeLabels(out, em, measure);
  }, [bar, frames, em, measure, now, nowX, timeZone, t, slim, gap, noModel]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {!slim &&
        bar.parts.map((p, i) => {
          const room = (bar.parts[i + 1]?.x0 ?? 1) - p.x0;
          const fits = (s: string) => (measure?.(s) ?? s.length * 0.56) + 0.4 < room * em;
          // On a small phone the words get smaller before one is cut: "our estimate" and "forecast" say that nobody measured it.
          const small = (s: string, wider = 1) => (size === "phone" && em ? { fontSize: `${Math.max(0.7, Math.min(1, (room * em) / ((measure?.(s) ?? s.length * 0.56) * wider + 0.4))).toFixed(2)}em` } : undefined);
          const when = t(NAMES[p.kind].when);
          const why = p.kind === "estimate" ? gap : p.kind === "model" && noModel;
          const what = why ? (why.find((w) => fits(size === "phone" ? w : `${when}: ${w}`)) ?? why.at(-1)!) : size === "phone" && !fits(t(NAMES[p.kind].what)) ? t(SLIM[p.kind].at(-1)!) : t(NAMES[p.kind].what);
          const words = `${when}${why ? ":" : ","} ${what}`;
          return (
            <span key={p.kind} className="absolute truncate text-ink-2" style={{ left: pc(p.x0), width: pc(room), top: u(g.name) }}>
              <span className="font-semibold text-ink" style={small(when, 1.07)}>{size === "row" && !fits(words) ? (why ? what : (SLIM[p.kind].map((n) => t(n)).find(fits) ?? t(SLIM[p.kind].at(-1)!))) : when}</span>
              {size === "phone" ? <span className="block truncate" style={small(what)}>{what}</span> : fits(words) && words.slice(when.length)}
              {size === "wide" && p.kind === "scans" && loading && fits(`${words}   ${loading}`) && <span className="ml-3 tabular">{loading}</span>}
            </span>
          );
        })}
      {nowX != null && <span className="absolute z-[1] w-0.5 -translate-x-1/2 bg-ink forced-colors:bg-[CanvasText]" style={{ left: pc(nowX), top: below(g.top - 5), height: u(g.fh + 10) }} />}
      <div ref={ref} className="absolute inset-x-0 h-4 tabular" style={{ top: below(g.axis) }}>
        {labels.map((l) => (
          // The word is for the mouse and the finger: on the keyboard and for screen readers the bar's keys do the same.
          <span key={l.key} onClick={l.key === "now" ? onNow : undefined} className={cn("absolute whitespace-nowrap", l.key === "now" ? "pointer-events-auto z-[3] cursor-pointer font-bold text-ink before:absolute before:-inset-x-2 before:top-0 before:-bottom-2.5 before:content-['']" : l.key === "estimate" ? "font-medium text-est" : "font-medium text-ink-2")} style={{ left: pc(l.left) }}>
            {l.text}
          </span>
        ))}
      </div>
    </div>
  );
});

/**
 * The bar: drag across it or press a place on it; the arrow keys, Home and End move it frame by frame. Every frame of
 * the loop is on it, and nothing that can't be shown.
 */
export function TimeScale({ size, now, timeZone, archived = false, className }: { /** Looking back: every frame is old. */ archived?: boolean; size: Size; now: number; timeZone?: PlaceZone; className?: string }) {
  const t = useT();
  const { loop } = useLoop();
  const { frames, index } = loop;
  const n = frames.length;
  const g = GEOMETRY[size];
  const silent = useRadarSilent();
  const gap = useMemo(() => loop.gap && GAPS[silent && /dry|few/.test(loop.gap) ? "none" : loop.gap].map((w) => t(w)), [loop.gap, silent, t]);
  // Without an estimate its hour stays on the bar, empty: that says why, and "Now" isn't the end. While it's being
  // worked out it's there too: the scans and the model's frames would move aside for it otherwise.
  const hour = !!gap || loop.estimateComing;
  const later = !!loop.noModel;
  const missing = loop.noModel === "missing";
  const bar = useMemo(() => layoutBar(frames, { hour, later }), [frames, hour, later]);
  const frame = frames[index];
  const own = useOwnMap();
  const loading = !loop.offline && !loop.newestOnly && n > 0 && loop.buffered < n ? t("Buffering {done}/{total}", { done: loop.buffered, total: n }) : null;
  const cell = bar.cells.find((c) => c.i === index);
  const at = cell && (cell.x0 + cell.x1) / 2;
  const shown = frame && bareTime(frameOnScreen(frame, own).time, timeZone, t);
  // After hours asleep the loop is last night's until the new scans are here, and a time alone doesn't say that.
  const scan = frames.findLast((f) => !f.forecast && !f.nowcast);
  const ago = size === "slim" && !archived && scan && frame && now - scan.time >= HOUR_MS ? timeAgo(frameOnScreen(frame, own).time, now, t) : null;
  const half = shown ? `${(shown.length * 0.3 + (ago ? ago.length * 0.25 + 0.5 : 0)).toFixed(1)}em` : "0px";

  const nowX = xOf(bar, now);
  const { setIndex } = loop;
  const toNow = useCallback(() => {
    const i = frameNow(bar, now);
    if (i != null) setIndex(i);
  }, [bar, now, setIndex]);

  /** `press`: also onto the frame that's showing, which stops the loop there. */
  const scrubTo = (e: React.PointerEvent<HTMLDivElement>, press = false) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const i = frameAt(bar, (e.clientX - r.left) / r.width, nowX == null ? null : { x: nowX, hold: (e.pointerType === "touch" ? HOLD_FINGER : HOLD_MOUSE) / r.width });
    if (i != null && (press || i !== index)) loop.setIndex(i);
  };
  // The part people can press is 44 px high, more than the track.
  const pad = Math.max(0, (44 - g.fh) / 2);
  const top = Math.max(0, g.top - pad);

  return (
    <div data-chrome className={cn("relative", size === "row" ? "text-[calc(12*var(--u))]" : "text-[calc(13*var(--u))]", "leading-[calc(16*var(--u))]", GROW, className)} style={{ height: below(g.h, 2) }}>
      {n > 0 ? (
        <Around bar={bar} frames={frames} size={size} now={now} timeZone={timeZone} loading={loading} gap={gap} missing={missing} onNow={toNow} />
      ) : (
        <>
          {(size === "slim" || loop.unavailable === "nowhere" || loop.unavailable === "unknown") && <span className="absolute left-0 font-semibold text-ink" style={{ top: u(g.name) }}>{loop.unavailable === "nowhere" ? t("No radar here") : loop.unavailable === "unknown" ? t("Can't be shown right now") : noTimeLabel(loop, t)}</span>}
          <span aria-hidden className={cn("absolute inset-x-0 rounded-full bg-surface-3", loop.isLoading && "animate-pulse")} style={{ top: below(g.top), height: u(g.fh) }} />
        </>
      )}
      {gap && <span className="sr-only">{`${t("Our estimate")}: ${gap[0]}`}</span>}
      {missing && <span className="sr-only">{`${t("Later")}: ${t(NO_MODEL[0])}`}</span>}
      <div
        className="group/bar absolute inset-x-0 cursor-pointer touch-none select-none outline-none!"
        style={{ top: below(top), height: u(g.top + g.fh + pad - top) }}
        role="slider"
        aria-label={t("Radar frame")}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={index + 1}
        aria-valuetext={frame ? `${shown}, ${frame.forecast ? `${t(frame.nowcast ? "our estimate" : "forecast")}, ` : ""}${ageOnScreen(frame, now, own, t)}` : noTimeLabel(loop, t)}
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
        {/* The keyboard's ring goes around the bar itself: around all that can be pressed it ran through the words above and below. */}
        <span
          aria-hidden
          className="absolute inset-x-0 z-[1] rounded-full outline-offset-2 outline-accent group-focus-visible/bar:outline-2 group-focus-visible/bar:outline-solid"
          style={{ top: u(g.top - top), height: u(g.fh) }}
        />
        {bar.parts.map((p, i) => (
          <span key={p.kind} aria-hidden className={cn("absolute flex overflow-hidden", CORNERS(bar.parts, i), (p.kind === "estimate" ? gap : p.kind === "model" && missing) ? "border border-dashed border-ink-2/70" : PART[p.kind].box)} style={{ left: pc(p.x0), width: pc(p.x1 - p.x0), top: u(g.top - top), height: u(g.fh) }}>
            {bar.cells.filter((c) => c.kind === p.kind).map((c) => (
              <span key={frames[c.i]!.id} className={cn("h-full flex-1", loop.ready[c.i] ? PART[p.kind].ready : PART[p.kind].waiting)} />
            ))}
          </span>
        ))}
        {at != null && (
          <span
            aria-hidden
            className="absolute z-[2] -translate-1/2 rounded-full border-[3px] border-surface-1 bg-ink forced-colors:bg-[Highlight]"
            style={{ left: `clamp(${u(g.knob / 2)}, ${pc(at)}, 100% - ${u(g.knob / 2)})`, top: u(g.top + g.fh / 2 - top), width: u(g.knob), height: u(g.knob) }}
          />
        )}
      </div>
      {/* Which picture is showing, over the knob: the slim bar has no other place for it. */}
      {size === "slim" && at != null && shown && (
        <span aria-hidden className="pointer-events-none absolute top-0 -translate-x-1/2" style={{ left: `clamp(${half}, ${pc(at)}, 100% - ${half})` }}>
          <span className="whitespace-nowrap">
            <FrameTime loop={loop} timeZone={timeZone} className="font-bold" />
            {ago && <small className="ml-1.5 text-[0.85em] font-medium text-ink-2">{ago}</small>}
          </span>
        </span>
      )}
    </div>
  );
}

export interface TimeBarProps {
  speed: Speed;
  onSpeed: (s: Speed) => void;
  now: number;
  timeZone?: PlaceZone;
  /** Looking back at a past date: the frame's day stands where its age would. */
  archived: boolean;
}

/** Desktop: across the bottom of the page. The buttons stand under the column, the bar under the map. */
export function DesktopTimeBar({ columnWidth, speed, onSpeed, now, timeZone, archived }: TimeBarProps & { /** Null while the column is hidden. */ columnWidth: string | null }) {
  const t = useT();
  const { loop } = useLoop();
  const own = useOwnMap();
  return (
    <div data-chrome className={cn("on-frame relative z-20 flex shrink-0 border-t border-line", BAR_UNIT)}>
      {/* "20.6em" is 330 px at the usual text size, and grows with everything in here. Four speeds for a finger need 358 px. */}
      <div className={cn("@container shrink-0 text-[calc(16*var(--u))]", !columnWidth && "w-[calc(340*var(--u))]")} style={columnWidth ? { width: columnWidth } : undefined}>
        <div className="flex h-full items-center gap-[calc(6*var(--u))] pl-[18px]">
          {/* With larger letters in the narrowest column the time and what it is need their room; the bar beside it steps too. */}
          <StepButton loop={loop} by={-1} className="@max-[18em]:hidden" />
          <PlayButton loop={loop} className="size-[calc(52*var(--u))]" />
          <StepButton loop={loop} by={1} className="@max-[18em]:hidden" />
          <div className="ml-[calc(10*var(--u))] min-w-0 flex-1 text-[calc(13.5*var(--u))] leading-[calc(18*var(--u))] text-ink-2 @max-[20.6em]:ml-1">
            {/* What the frame is has a line of its own: beside the time "forecast" and "our estimate" were cut, and they say that nobody measured it. */}
            <p className="overflow-hidden">
              <FrameTime loop={loop} timeZone={timeZone} className="text-[calc(21*var(--u))] leading-[calc(25*var(--u))] font-bold tracking-[-0.015em] @max-[20.6em]:text-[min(calc(21*var(--u)),23px)] @max-[20.6em]:whitespace-normal" />
              <span className="block tabular @max-[20.6em]:hidden pointer-coarse:@max-[22.4em]:hidden">{frameNote(loop, now, own, t, archived, timeZone)}</span>
            </p>
            <SpeedRow speed={speed} onSpeed={onSpeed} className="mt-[calc(2*var(--u))] pointer-coarse:mt-0 ml-[calc(-9*var(--u))] @max-[20.6em]:hidden pointer-coarse:@max-[22.4em]:hidden" />
            <p className="hidden items-center gap-2 @max-[20.6em]:flex pointer-coarse:@max-[22.4em]:flex">
              <SpeedButton speed={speed} onSpeed={onSpeed} className="h-[calc(32*var(--u))] shrink-0 rounded-[var(--radius-control)] bg-surface-3 px-[calc(8*var(--u))] font-[650] text-ink pointer-coarse:h-11 pointer-coarse:min-w-11" />
              <span className="min-w-0 break-words tabular">{frameNote(loop, now, own, t, archived, timeZone)}</span>
            </p>
          </div>
        </div>
      </div>
      <TimeScale size="wide" now={now} timeZone={timeZone} className="mr-6 min-w-0 flex-1" />
    </div>
  );
}

const GHOST =
  "inline-flex h-[calc(44*var(--u))] shrink-0 items-center justify-center gap-[7px] rounded-[max(9px,var(--radius-control))] border border-line-strong px-[calc(10*var(--u))] text-[calc(14*var(--u))] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-surface-2 aria-expanded:bg-surface-3 min-w-[calc(44*var(--u))]";

/**
 * Phones: under the map and its scale strip. At first one row: play, the scans and the next hour, and "More", which
 * brings the hours after that, the key, the speed and the tools (`more`). `row` is a phone on its side: everything in one line.
 */
export function PhoneTimeBar({
  speed,
  onSpeed,
  now,
  timeZone,
  archived,
  source,
  scale,
  tools,
  more,
  onMore,
  row = false,
}: TimeBarProps & { source?: string; /** The colour scale: a strip above, or inside the row. */ scale: React.ReactNode; /** The Key and Tools buttons. */ tools: { key: React.ReactNode; menu: React.ReactNode }; more: boolean; /** With the button that was pressed, which stays the last thing in the bar. */ onMore: (open: boolean, button: HTMLElement) => void; row?: boolean }) {
  const t = useT();
  const { loop } = useLoop();
  // With no frame there's nothing it could be the source of. While our own map is up, the line on the map says whose it is.
  const own = useOwnMap();
  const frame = loop.frames[loop.index];
  const from = frame && !frame.forecast && own.state !== "shown" ? (source ?? loop.sourceLabel) : null;
  const time = (
    <p className={cn("min-w-max flex-1 text-[calc(13*var(--u))] leading-[calc(17*var(--u))] text-ink-2 tabular", row && "w-auto min-w-[calc(128*var(--u))] flex-none")}>
      <FrameTime loop={loop} timeZone={timeZone} className="block min-w-[calc(80*var(--u))] text-[calc(18.5*var(--u))] max-[379px]:text-[calc(16.5*var(--u))] leading-[calc(22*var(--u))] font-bold tracking-[-0.01em]" />
      {/* Only the time sets the width: it's never cut, and the bar doesn't shift while the loop plays. An older forecast's hour stands in a second line, and the row has room for that. */}
      <span className={cn("block w-0 min-w-full", frame?.run ? "leading-[calc(13.5*var(--u))] text-balance line-clamp-2" : "truncate")}>
        {frameNote(loop, now, own, t, archived, timeZone, "forecast from {time}")}
        {/* The radar's name where there's room for all of it. */}
        {from && <span className={cn(!row && "max-[379px]:hidden")}>, {from}</span>}
      </span>
    </p>
  );
  const play = <PlayButton loop={loop} className="size-[calc(44*var(--u))]" iconClass="size-[calc(21*var(--u))]" />;
  const speedButton = <SpeedButton speed={speed} onSpeed={onSpeed} className={cn(GHOST, "min-w-[calc(44*var(--u))] px-1")} />;
  // One row and two are different buttons: the keyboard's place would be lost when a warning comes or ends.
  const box = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) box.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [row]);
  const holds = { ref: box, onFocus: () => (focused.current = true), onBlur: () => (focused.current = false) };
  if (row) {
    return (
      <div {...holds} data-chrome className={cn("on-frame relative z-20 flex shrink-0 items-center gap-2.5 border-t border-line px-3", BAR_UNIT)}>
        {play}
        {time}
        <TimeScale size="row" now={now} timeZone={timeZone} className="min-w-0 flex-1" />
        {tools.key}
        {speedButton}
        {tools.menu}
      </div>
    );
  }
  const toggle = (
    <button type="button" aria-expanded={more} onClick={(e) => onMore(!more, e.currentTarget)} className={cn(GHOST, "px-[calc(9*var(--u))]")}>
      {more ? t("Less") : t("More")}
    </button>
  );
  return (
    <div {...holds} data-chrome className={cn("on-frame relative shrink-0 border-t border-line px-3 pb-1", BAR_UNIT)}>
      <div className="pt-2.5">{scale}</div>
      {more && (
        <div className="flex min-h-[calc(54*var(--u))] flex-wrap items-center gap-2 max-[379px]:gap-1.5 pt-[calc(5*var(--u))]">
          {play}
          {time}
          {tools.key}
          {speedButton}
          {tools.menu}
        </div>
      )}
      {/* The same bar and button before and after, so the focus stays where it was. */}
      <div className={cn("flex items-center gap-[calc(12*var(--u))]", more ? "pt-[calc(6*var(--u))]" : "pt-[calc(5*var(--u))]")}>
        {!more && play}
        <TimeScale key="bar" size={more ? "phone" : "slim"} now={now} timeZone={timeZone} archived={archived} className="min-w-0 flex-1" />
        {toggle}
      </div>
    </div>
  );
}
export { GHOST as GHOST_BUTTON };
