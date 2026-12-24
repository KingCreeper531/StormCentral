"use client";

import { useEffect, useMemo, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { PolygonalGeometry } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { aboutPeople, type Gap, insideArea, LIST_YEARS, PEOPLE_YEAR } from "@/lib/places/places";
import { areaToCount, COUNTED_KINDS, countLine, countPlaces, shapeKey, type CountedKind } from "@/lib/warning-places";
import { PlaceCreditsButton } from "./place-credits";

/** What a warning's block shows. */
export interface Counted {
  people: number;
  places: Record<CountedKind, number>;
  /** What our lists lack here. */
  missing: readonly Gap[];
}

/** The last answers by shape: a warning that's opened again, or comes again with the next look at the feed, has them at once. */
const answers = new Map<string, Counted>();
const KEEP = 20;
/** No answer by then counts as none. A connection that hangs is given up and asked again after a while, so it may take 20 seconds. */
const TIMEOUT_MS = 25_000;

/**
 * Who lives in a storm warning's shape and what is mapped there. It goes last, after the warning's own text and its
 * safety instructions, so it can come whenever it's ready and moves nothing. Without an answer nothing is said.
 */
export function InThisWarning({ alert }: { alert: WeatherAlert }) {
  const shape = areaToCount(alert);
  const key = useMemo(() => shape && shapeKey(shape), [shape]);
  return shape && key ? <Block key={key} id={key} shape={shape} /> : null;
}

function Block({ id, shape }: { id: string; shape: PolygonalGeometry }) {
  const [counted, setCounted] = useState<Counted | null>(() => answers.get(id) ?? null);
  // The block is made anew for another shape, so this one stays.
  const [area] = useState(shape);
  useEffect(() => {
    if (answers.has(id)) return;
    const ctl = new AbortController();
    const tooLong = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    // In a chain, so that anything thrown on the way counts as no answer too.
    void Promise.resolve()
      .then(() => insideArea(area, ctl.signal))
      .then(
        (r) => {
          if (!r || ctl.signal.aborted) return;
          const got = { people: r.people, places: countPlaces(r.places), missing: r.missing };
          answers.set(id, got);
          if (answers.size > KEEP) answers.delete(answers.keys().next().value!);
          setCounted(got);
        },
        () => {},
      )
      .finally(() => clearTimeout(tooLong));
    return () => {
      clearTimeout(tooLong);
      ctl.abort();
    };
  }, [id, area]);
  return counted && <Figures counted={counted} />;
}

export function Figures({ counted: { people, places, missing } }: { counted: Counted }) {
  const t = useT();
  const n = { n: aboutPeople(people).toLocaleString(t.locale), year: PEOPLE_YEAR };
  const few = people < 100;
  const notes = [
    t("From public lists, not a count of who is there now: some places may have closed or be missing."),
    missing.includes("assistedLiving") && t("Assisted living homes aren't all on our lists here."),
    missing.includes("privateSchools") && t("Private schools aren't on our lists here."),
    t("Not every emergency room is listed."),
    !(missing.includes("mobileHomes") && !places.mobileHomes) && t("Mobile home parks are from {years}, some seen only on aerial pictures.", { years: LIST_YEARS.mobileHomes }),
    t("Many mobile homes are not in a park."),
  ];
  return (
    <section className="mt-3 border-t border-line pt-3">
      <p className="label">{t("In this warning")}</p>
      <p className="mt-0.5 text-[0.9375rem] leading-6 font-medium text-ink tabular">
        <span className="md:hidden">{few ? t("Fewer than 100 people ({year} Census)", n) : t("About {n} people ({year} Census)", n)}</span>
        <span className="max-md:hidden">{few ? t("Fewer than 100 people lived here in the {year} Census", n) : t("About {n} people lived here in the {year} Census", n)}</span>
      </p>
      <ul className="mt-1.5 space-y-1 text-[0.8125rem]">
        {/* There are 57 emergency hospitals in the country: a line only where there is one. */}
        {COUNTED_KINDS.filter((k) => k !== "emergencyHospital" || places[k]).map((k) => {
          const { label, value } = countLine(k, places[k], missing);
          return (
            <li key={k} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-ink-2">{t(label)}</span>
              <span className="ml-auto font-medium text-ink tabular">{t(value, { n: places[k].toLocaleString(t.locale) })}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">{notes.filter(Boolean).join(" ")}</p>
      <PlaceCreditsButton className="mt-1 text-xs" />
    </section>
  );
}
