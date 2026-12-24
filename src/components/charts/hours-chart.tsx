"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import { useWarned } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { monotonePath, segments } from "@/lib/charts";
import { chanceIn, SOME_CHANCE } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { hourMarks } from "@/lib/weather/hour-marks";
import { fallsIn, hourWord } from "@/lib/weather/hour-word";
import { fmtIn, hourRange, pick } from "@/lib/weather/view";
import { describeCode, iconName } from "@/lib/weather/wmo";
import { SkyIcon } from "../daily/sky-icon";
import { DetailSlot, TAP, warm } from "./detail-slot";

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
 * strip. Under a warning it lies over what's next to it, so nothing moves: on
 * a phone above the strip, where the screen ends below it.
 *
 *  - `band`: beside the rain, under the storm map
 *  - `stage`: the big one of a quiet day: the space under the curve is filled, and the warmest hours and sunset are marked
 *  - `flat`: no curve, the temperatures in a row (a phone under a warning)
 */
export function HoursChart({ f, now, look = "band", stern, className, heading, bleed }: {
  f: Forecast;
  now: number;
  look?: "band" | "stage" | "flat";
  /** A warning leads the page: icons without the sun. */
  stern?: boolean;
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
  const top = Math.max(...idx.map((i) => f.hourly.precipProb[i] ?? 0));
  const least = top < SOME_CHANCE && (chanceIn(f, idx) ?? 0) >= SOME_CHANCE ? SMALL_CHANCE : SOME_CHANCE;
  const wet = top >= least;
  /** How far a figure moves aside, in rem, so a steep curve doesn't run through it: away from the higher neighbour. */
  const aside = (k: number) => {
    const higher = (n: number) => Math.max(0, ((temps[n] ?? -Infinity) - temps[k]!) / span);
    return look === "stage" ? Math.max(-1, Math.min(1, (higher(k - 1) - higher(k + 1)) * 6)) * 0.75 : 0;
  };
  const marks = look === "stage" ? hourMarks(f, now, idx, { t, units: fmt.units }) : [];

  const words = useWarned(now) || stern ? [] : idx.map((i) => hourWord(f, fallsIn(f, i, now)));
  const [open, setOpen] = useState<number | null>(null);
  const [live, setLive] = useState<HTMLElement | null>(null);
  const shown = idx.find((i) => f.hourly.time[i] === open);
  /** The one hour that Tab stops at; the arrow keys go on from there. */
  const [stop, setStop] = useState(0);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const hour = (e.target as Element).closest("li");
    const next = e.key === "ArrowRight" ? hour?.nextSibling : e.key === "ArrowLeft" ? hour?.previousSibling : null;
    if (!next) return;
    e.preventDefault();
    (next.firstChild as HTMLElement).focus();
  };

  const page = (dir: 1 | -1) => {
    const el = strip.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className={cn("relative flex min-w-0 flex-col", className)} style={{ "--lw": words.some(Boolean) ? "1em" : "0em" } as React.CSSProperties}>
      <div className={cn("mb-3 flex min-h-6 flex-wrap items-center gap-2 md:mb-5", look === "stage" && "md:mb-[1.375rem]", bleed && "px-4 pointer-coarse:sr-only")}>
        <div className="min-w-min flex-1">{heading}</div>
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
          look === "flat" ? "h-[calc(5.8125em+var(--lw))] grow-0" : look === "band" ? cn("h-[calc(12.25em+var(--lw))] [--bot:1em] [--top:calc(6.25em+var(--lw))] max-md:h-[calc(10.75em+var(--lw))] max-md:[--bot:1.125em]", wet ? "max-md:[--top:calc(6.125em+var(--lw))]" : "max-md:[--top:5.5em]") : "[--bot:7.625em] [--top:calc(7.25em+var(--lw))] [--words:1.75em] [@media(max-height:499px)]:[--bot:3.5em] [@media(max-height:499px)]:[--top:calc(6em+var(--lw))]",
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
          <ol className="flex h-full w-full" aria-label={t("Hourly forecast")} onKeyDown={onKeyDown} {...warm}>
            {idx.map((i, k) => {
              const pop = f.hourly.precipProb[fallsIn(f, i, now)] ?? 0;
              const temp = f.hourly.temp[i];
              const sky = t(describeCode(f.hourly.code[i]).label);
              const time = hourFmt.format(f.hourly.time[i]! * 1000);
              const word = words[k];
              const plotted = look !== "flat" && temp != null;
              return (
                <li key={i} className="flex h-full w-(--hw) shrink-0 grow snap-start">
                  <button
                    type="button"
                    aria-expanded={shown === i}
                    tabIndex={k === Math.min(stop, idx.length - 1) ? 0 : -1}
                    onFocus={() => setStop(k)}
                    onClick={() => setOpen(shown === i ? null : f.hourly.time[i]!)}
                    className={cn("relative flex size-full flex-col items-center text-center whitespace-nowrap", TAP)}
                  >
                    <span className={cn("text-[0.8125rem] leading-4 tabular", k === 0 ? "font-semibold text-ink" : "text-ink-2")}>{k === 0 ? t("Now") : time}</span>
                    <SkyIcon name={iconName(f.hourly.code[i], f.hourly.isDay[i] === 1)} stern={stern} size={look === "stage" ? 40 : 36} animated={false} className={cn("mt-1", look === "stage" ? "w-[2.5rem]" : "w-[2.25rem]")} />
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
                      {word && (
                        <>
                          <span className="sr-only">, </span>
                          <span className="block font-normal">{t(word)}</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <p ref={setLive} aria-live="polite" className="sr-only" />
      {shown != null && (
        <div className={cn(stern ? cn("absolute inset-x-0 z-30 border-y border-line bg-surface-1 px-4", look === "flat" ? "bottom-full" : "top-full") : cn("min-h-[7.75rem] border-t border-line", bleed && "mx-4"))}>
          <DetailSlot f={f} now={now} of="hour" i={shown} live={live} stern={stern} />
        </div>
      )}
    </div>
  );
}
