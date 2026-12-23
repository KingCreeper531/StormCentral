"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { WeatherAlert } from "@/lib/api/types";
import type { PolygonalGeometry } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS } from "@/lib/place-words";
import { aboutPeople, insideArea, LIST_YEARS, PEOPLE_YEAR } from "@/lib/places/places";
import { areaToCount, COUNTED_KINDS, countPlaces, listYears, shapeKey, type CountedKind } from "@/lib/warning-places";

/** What a warning's block shows. */
export interface Counted {
  people: number;
  places: Record<CountedKind, number>;
}

/** The last answers by shape: a warning that's opened again, or comes again with the next look at the feed, has them at once. */
const answers = new Map<string, Counted>();
const KEEP = 20;
/** No answer by then counts as none. */
const TIMEOUT_MS = 20_000;
/** An empty place that closes this soon after the card opened is still part of its opening. */
const OPENING_MS = 250;

/**
 * Who lives in a storm warning's shape and what is mapped there. It never holds up the warning's own text: while the
 * answer is on its way the block takes the room it will need, so the text below stays where it is when the numbers come.
 * Without an answer the room closes again and nothing is said.
 */
export function InThisWarning({ alert }: { alert: WeatherAlert }) {
  const shape = areaToCount(alert);
  const key = useMemo(() => shape && shapeKey(shape), [shape]);
  return shape && key ? <Block key={key} id={key} shape={shape} /> : null;
}

function Block({ id, shape }: { id: string; shape: PolygonalGeometry }) {
  const [got, setGot] = useState<Counted | "asking" | "none">(() => answers.get(id) ?? "asking");
  const box = useRef<HTMLElement>(null);
  // The block is made anew for another shape, so this one stays.
  const [area] = useState(shape);
  useEffect(() => {
    if (answers.has(id)) return;
    const ctl = new AbortController();
    const since = performance.now();
    let over = false;
    let closing: Animation | null = null;
    const tooLong = setTimeout(() => {
      ctl.abort();
      settle(null);
    }, TIMEOUT_MS);
    const settle = (r: Awaited<ReturnType<typeof insideArea>>) => {
      if (over) return;
      over = true;
      clearTimeout(tooLong);
      if (!r) {
        closing = closeRoom(box.current, performance.now() - since > OPENING_MS, () => setGot("none"));
        return;
      }
      const counted = { people: r.people, places: countPlaces(r.places) };
      answers.set(id, counted);
      if (answers.size > KEEP) answers.delete(answers.keys().next().value!);
      setGot(counted);
    };
    // In a chain, so that anything thrown on the way counts as no answer too.
    void Promise.resolve()
      .then(() => insideArea(area, ctl.signal))
      .then(settle, () => settle(null));
    return () => {
      over = true;
      clearTimeout(tooLong);
      closing?.cancel();
      ctl.abort();
    };
  }, [id, area]);
  if (got === "none") return null;
  return <Figures ref={box} counted={got === "asking" ? null : got} />;
}

/** Numbers as wide as most, for the bars that stand in for them. */
const STAND_IN: Counted = { people: 10_000, places: { school: 10, care: 10, mobileHomes: 10, airport: 10 } };

/** The numbers, or with null gray bars exactly where they will be. */
export function Figures({ counted, ref }: { counted: Counted | null; ref?: React.Ref<HTMLElement> }) {
  const t = useT();
  const { people, places } = counted ?? STAND_IN;
  const text = (s: string) => (counted ? s : <span className="skeleton box-decoration-clone text-transparent select-none">{s}</span>);
  const { from, to } = listYears(LIST_YEARS);
  return (
    <section ref={ref} aria-hidden={!counted || undefined} className="mt-3 border-t border-line pt-3">
      <p className="label">{text(t("In this warning"))}</p>
      <p className="mt-0.5 text-[15px] leading-6 font-medium text-ink tabular">
        {text(
          people < 100
            ? t("Fewer than 100 people live here ({year} Census)", { year: PEOPLE_YEAR })
            : t("About {n} people live here ({year} Census)", { n: aboutPeople(people).toLocaleString(t.locale), year: PEOPLE_YEAR }),
        )}
      </p>
      <ul className="mt-1.5 space-y-1 text-[13px]">
        {COUNTED_KINDS.map((k) => (
          <li key={k} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink-2">{text(t(PLACE_KINDS[k].many))}</span>
            <span className="shrink-0 font-medium text-ink tabular">{text(places[k] ? t("{n} mapped", { n: places[k].toLocaleString(t.locale) }) : t("none mapped"))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">
        {text(
          `${from === to ? t("Places from public lists of {year}: some may have closed or be missing.", { year: from }) : t("Places from public lists of {from} to {to}: some may have closed or be missing.", { from, to })} ${t("Many mobile homes are not in a park.")}`,
        )}
      </p>
    </section>
  );
}

/** Takes the empty room away. Text that's being read below it stays put or glides up, it never jumps. */
function closeRoom(el: HTMLElement | null, slowly: boolean, gone: () => void): Animation | null {
  if (!el) {
    gone();
    return null;
  }
  const scroller = scrollerOf(el);
  const top = scroller?.getBoundingClientRect().top ?? 0;
  if (scroller && el.getBoundingClientRect().bottom <= top) {
    // Scrolled past: browsers that keep the text in place do so by themselves, the others are helped.
    const before = scroller.scrollHeight;
    flushSync(gone);
    if (!CSS.supports("overflow-anchor", "auto")) scroller.scrollTop -= before - scroller.scrollHeight;
    return null;
  }
  if (!slowly || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    gone();
    return null;
  }
  const s = getComputedStyle(el);
  el.style.overflow = "hidden";
  const run = el.animate(
    [
      { height: `${el.offsetHeight}px`, marginTop: s.marginTop, paddingTop: s.paddingTop, borderTopWidth: s.borderTopWidth, opacity: 1 },
      { height: "0px", marginTop: "0px", paddingTop: "0px", borderTopWidth: "0px", opacity: 0 },
    ],
    { duration: 220, easing: "ease-out", fill: "forwards" },
  );
  run.onfinish = gone;
  return run;
}

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}
