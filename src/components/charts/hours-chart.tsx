"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Forecast } from "@/lib/api/open-meteo";
import { useFormat } from "@/hooks/use-format";
import { monotonePath, segments } from "@/lib/charts";
import { chanceIn, someChance } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { hourMarks } from "@/lib/weather/hour-marks";
import { fallsIn, skyName } from "@/lib/weather/hour-row";
import { maySnow } from "@/lib/weather/sentences";
import { fmtIn, pick } from "@/lib/weather/view";
import { hourRange } from "@/lib/weather/day-view";
import { iconName } from "@/lib/weather/wmo";
import { SkyIcon } from "../daily/sky-icon";
import { DetailSlot, TAP, tapped, warm, type Tapped } from "./detail-slot";

/** As many hours as there are in "the next 24 hours", this one included. */
const HOURS = 25;
/** How wide an hour is at least, in the strip's own text size: "12 PM", and longer clock times ("12 p.m."). */
const HOUR_EM = 3.0375;
const LONG_HOUR_EM = 3.375;
/** Where small chances add up to a real one and no hour has more, they get a figure from here on. */
const SMALL_CHANCE = 10;

/** Tracks whether a horizontal scroller is at either end (for the paging buttons), and hands it `--fit`: the width at which only whole hours are seen. */
function useScrollEdges<T extends HTMLElement>(hourEm: number) {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft <= 1;
      const end = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    el.addEventListener("scroll", update, { passive: true });
    const fit = () => {
      const least = parseFloat(getComputedStyle(el).fontSize) * hourEm;
      el.style.setProperty("--fit", `${el.clientWidth / Math.max(1, Math.floor(el.clientWidth / least))}px`);
      update();
    };
    // Also delivers the initial measurement, before the first paint.
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [hourEm]);
  return [ref, edges] as const;
}

/** Words under one of the hours. They show only while the strip shows all of them: never half a sentence at its edge. */
function Mark({ text, left }: { text: string; left: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => (el.style.opacity = e!.intersectionRatio > 0.97 ? "" : "0"), { root: el.closest("[role=group]"), threshold: [0, 0.5, 0.97, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <p ref={ref} aria-hidden className="pointer-events-none absolute bottom-0 flex h-(--words) -translate-x-1/2 flex-col items-center whitespace-nowrap text-ink-2 transition-opacity" style={{ left }}>
      <span className="mb-1 h-1.5 w-px bg-line-strong" />
      <span className="text-[0.84375rem] leading-[1.125rem]">{text}</span>
    </p>
  );
}

const ARROW =
  "grid size-[2.125rem] place-items-center rounded-[var(--radius-control)] border border-line text-ink-2 transition-colors hover:border-line-strong hover:text-ink disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-11";

/**
 * The next 24 hours in one drawing: time, sky, chance of rain and the
 * temperature on one curve, every hour the same width. A list for screen
 * readers, a strip to swipe or scroll with the arrow keys, and buttons that
 * turn a page for the mouse. A tap on an hour says more about it, under the
 * strip; `under`: somewhere else on the page, where nothing gives way to it.
 * It closes when a warning takes the lead.
 *
 *  - `band`: beside the rain, under the storm map
 *  - `stage`: the big one of a quiet day: the space under the curve is filled, and the warmest hours and sunset are marked
 *  - `flat`: no curve, the temperatures in a row (a phone under a warning)
 */
export function HoursChart({ f, now, look = "band", stern, warned, under, className, heading, bleed }: {
  f: Forecast;
  now: number;
  look?: "band" | "stage" | "flat";
  /** A warning leads the page: icons without the sun. */
  stern?: boolean;
  /** See `wary` in daily/stage.tsx. */
  warned?: boolean;
  under?: HTMLElement | null;
  className?: string;
  heading: React.ReactNode;
  /** The strip runs to the edges of a phone's screen, right under the temperature: its heading is for screen readers, and for a mouse in a narrow window. */
  bleed?: boolean;
}) {
  const t = useT();
  const fmt = useFormat();
  const { idx } = hourRange(f, now, HOURS);
  const hourFmt = fmtIn(f.timezone, { hour: "numeric" }, t.locale);
  const hourEm = idx.some((i) => hourFmt.format(f.hourly.time[i]! * 1000).length > 5) ? LONG_HOUR_EM : HOUR_EM;
  const [strip, edges] = useScrollEdges<HTMLDivElement>(hourEm);
  const temps = pick(f.hourly.temp, idx);
  const known = temps.filter((v): v is number => v != null && Number.isFinite(v));
  const max = Math.max(...known);
  const span = known.length ? Math.max(max - Math.min(...known), 3) : 1;
  /** 0 at the top of the curve's space, 1 at its bottom. */
  const y = (v: number) => (max - v) / span;
  const runs = look === "flat" ? [] : segments(idx.map((_, k) => k), temps, (k) => k * 100 + 50, (v) => y(v) * 1000);
  const top = Math.max(...idx.map((i) => f.hourly.precipProb[fallsIn(f, i)] ?? 0));
  const some = someChance(f);
  const least = top < some && (chanceIn(f, idx.map((i) => fallsIn(f, i))) ?? 0) >= some ? SMALL_CHANCE : some;
  const wet = top >= least;
  // What the percentages are, once for the row: a screen reader hears it with each.
  const snow = idx.some((i) => (f.hourly.precipProb[fallsIn(f, i)] ?? 0) >= least && maySnow(f, fallsIn(f, i)));
  const percent = wet && (
    <p aria-hidden className={cn("text-[0.8125rem] leading-4 text-ink-2", bleed && "px-4 pt-1.5")}>
      <span className="font-semibold text-(--rain-text)">%</span> {snow ? t("is the chance of rain or snow") : t("is the chance of rain")}
    </p>
  );
  /** How far a figure moves aside, in rem, so a steep curve doesn't run through it: away from the higher neighbour. */
  const aside = (k: number) => {
    const higher = (n: number) => Math.max(0, ((temps[n] ?? -Infinity) - temps[k]!) / span);
    return look === "stage" ? Math.max(-1, Math.min(1, (higher(k - 1) - higher(k + 1)) * 6)) * 0.75 : 0;
  };
  const marks = look === "stage" ? hourMarks(f, now, idx, { t, units: fmt.units }) : [];

  const [open, setOpen] = useState<Tapped | null>(null);
  const [live, setLive] = useState<HTMLElement | null>(null);
  const shown = idx.find((i) => f.hourly.time[i] === open?.time);
  /** The one hour that Tab stops at; the arrow keys go on from there. */
  const [stop, setStop] = useState(0);
  const first = f.hourly.time[idx[0]!];
  const [was, setWas] = useState({ first, stern });
  if (was.first !== first || was.stern !== stern) {
    setWas({ first, stern });
    if (stern && !was.stern) setOpen(null);
    // As an hour ends, the open "Now" goes on with the new one.
    else if (open && first != null && open.time === was.first && first > open.time) setOpen({ ...open, time: first });
  }
  /** The keyboard is on one of the hours. When that one is over and gone, it goes on to the new "Now". */
  const held = useRef(false);
  useLayoutEffect(() => {
    if (held.current && !strip.current?.contains(document.activeElement)) strip.current?.querySelector<HTMLElement>("li button")?.focus({ preventScroll: true });
  }, [first, strip]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(null);
    const hour = (e.target as Element).closest("li");
    const next = e.key === "ArrowRight" ? hour?.nextSibling : e.key === "ArrowLeft" ? hour?.previousSibling : null;
    if (!next) return;
    e.preventDefault();
    (next.firstChild as HTMLElement).focus();
  };

  const detail = shown != null && (
    <div className={cn("border-t border-line", under ? "px-4" : "min-h-[7.75rem]", !under && bleed && "mx-4")}>
      <DetailSlot f={f} now={now} of="hour" i={shown} live={live} tap={open!.tap} stern={stern} warned={warned} />
    </div>
  );

  const page = (dir: 1 | -1) => {
    const el = strip.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className={cn("relative flex min-w-0 flex-col", className)}>
      <div className={cn("mb-3 flex min-h-6 flex-wrap items-center gap-2 md:mb-5", look === "stage" && "md:mb-[1.375rem]", bleed && "px-4 pointer-coarse:sr-only")}>
        <div className="min-w-min flex-1">{heading}</div>
        {!bleed && percent}
        {!(edges.start && edges.end) && (
          <div className="-my-1.5 hidden shrink-0 gap-2 pointer-fine:flex print:hidden">
            <button type="button" className={ARROW} aria-label={t("Earlier hours")} title={t("Earlier hours")} disabled={edges.start} onClick={() => page(-1)}>
              <ChevronLeft className="size-[1.125rem]" aria-hidden />
            </button>
            <button type="button" className={ARROW} aria-label={t("Later hours")} title={t("Later hours")} disabled={edges.end} onClick={() => page(1)}>
              <ChevronRight className="size-[1.125rem]" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <div
        ref={strip}
        role="group"
        aria-label={t("Hourly forecast")}
        className={cn(
          // Measured in the text's own size (em of this 1 rem), so larger text gets wider hours and room above the curve.
          "no-scrollbar relative min-h-0 grow snap-x overflow-x-auto overflow-y-hidden overscroll-x-contain text-[1rem]",
          bleed && "scroll-pl-[0.3125rem]",
          look === "flat" ? "h-[5.8125em] grow-0" : look === "band" ? cn("h-[12.25em] [--bot:1em] [--top:6.25em] max-md:h-[10.75em] max-md:[--bot:1.125em]", wet ? "max-md:[--top:6.125em]" : "max-md:[--top:5.5em]") : "[--bot:7.625em] [--top:7.25em] [--words:1.75em] [@media(max-height:499px)]:[--bot:3.5em] [@media(max-height:499px)]:[--top:6em]",
        )}
      >
        <div className={cn("relative flex h-full w-max min-w-full", bleed ? "ml-[0.3125rem] [--hw:3.375em]" : "[--hw:var(--fit,3.375em)]")} style={{ minWidth: `max(100%, calc(var(--hw) * ${idx.length}))` }}>
          {look === "stage" && (
            // The space under the curve, down to where the marks' words begin.
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bottom-(--words) overflow-hidden">
              <svg className="absolute inset-x-0 top-(--top) h-[calc(100%+var(--words)-var(--top)-var(--bot))] w-full overflow-visible" viewBox={`0 0 ${idx.length * 100} 1000`} preserveAspectRatio="none">
                {runs.map((r, i) => (
                  <path key={i} d={`${monotonePath(r)}L${r.at(-1)!.x},99999L${r[0]!.x},99999Z`} fill="var(--color-surface-2)" />
                ))}
              </svg>
            </div>
          )}
          {runs.length > 0 && (
            <svg
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-(--top) h-[calc(100%-var(--top)-var(--bot))] w-full overflow-visible"
              viewBox={`0 0 ${idx.length * 100} 1000`}
              preserveAspectRatio="none"
            >
              {runs.map((r, i) => (
                <path key={i} d={monotonePath(r)} fill="none" stroke="var(--curve,var(--color-ink))" strokeWidth={2.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          )}
          {marks.map((m) => (
            <Mark key={m.id} text={m.text} left={`${((m.at + 0.5) / idx.length) * 100}%`} />
          ))}
          <ol className="flex h-full w-full" aria-label={t("Hourly forecast")} onKeyDown={onKeyDown} {...warm} onBlur={() => (held.current = false)}>
            {idx.map((i, k) => {
              const pop = f.hourly.precipProb[fallsIn(f, i)] ?? 0;
              const temp = f.hourly.temp[i];
              const code = f.hourly.code[fallsIn(f, i)];
              const sky = t(skyName(code));
              const time = hourFmt.format(f.hourly.time[i]! * 1000);
              const plotted = look !== "flat" && temp != null;
              return (
                <li key={f.hourly.time[i]} className="flex h-full w-(--hw) shrink-0 grow snap-start">
                  <button
                    type="button"
                    aria-expanded={shown === i}
                    tabIndex={k === Math.min(stop, idx.length - 1) ? 0 : -1}
                    onFocus={() => {
                      held.current = true;
                      setStop(k);
                    }}
                    onClick={() => setOpen(shown === i ? null : tapped(f.hourly.time[i]!))}
                    className={cn("relative flex size-full flex-col items-center text-center whitespace-nowrap", TAP)}
                  >
                    <span className={cn("text-[0.8125rem] leading-4 tabular", k === 0 ? "font-semibold text-ink" : "text-ink-2")}>{k === 0 ? t("Now") : time}</span>
                    <SkyIcon name={iconName(code, f.hourly.isDay[i] === 1)} stern={stern} size={look === "stage" ? 40 : 36} animated={false} className={cn("mt-1", look === "stage" ? "w-[2.5rem]" : "w-[2.25rem]")} />
                    {plotted && (
                      <span
                        aria-hidden
                        className={cn("absolute left-1/2 -translate-1/2 rounded-full", k === 0 ? "size-[0.625rem] bg-ink" : "size-[0.5rem] border-2 border-(--curve,var(--color-ink)) bg-surface-1")}
                        style={{ top: `calc(var(--top) + (100% - var(--top) - var(--bot)) * ${y(temp).toFixed(4)})` }}
                      />
                    )}
                    <span
                      className={plotted ? "absolute left-1/2 -translate-x-1/2 -translate-y-full pb-[0.5rem]" : "order-3 mt-auto"}
                      style={plotted ? { top: `calc(var(--top) + (100% - var(--top) - var(--bot)) * ${y(temp).toFixed(4)})`, marginLeft: `${aside(k).toFixed(3)}em` } : undefined}
                    >
                      <span className={cn("block leading-5 font-[650] text-ink tabular", look === "stage" || k === 0 || look === "flat" ? "text-base" : "text-[0.9375rem]")}>
                        {fmt.temp(temp)}
                        <span className="sr-only">, {sky}</span>
                      </span>
                    </span>
                    <span className="order-2 text-[0.8125rem] leading-4 font-semibold text-(--rain-text) tabular">
                      {pop >= least ? (
                        <>
                          {pop}%<span className="sr-only"> {t("chance of precipitation")}</span>
                        </>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      {bleed && percent}
      <p ref={setLive} aria-live="polite" className="sr-only" />
      {detail && (under ? createPortal(detail, under) : detail)}
    </div>
  );
}
