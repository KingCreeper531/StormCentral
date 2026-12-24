"use client";

import { useEffect, useMemo, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { PolygonalGeometry } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS } from "@/lib/place-words";
import { aboutPeople, insideArea, LIST_YEARS, PEOPLE_YEAR } from "@/lib/places/places";
import { areaToCount, COUNTED_KINDS, countPlaces, hardlyListed, listYears, shapeKey, type CountedKind } from "@/lib/warning-places";

/** What a warning's block shows. */
export interface Counted {
  people: number;
  places: Record<CountedKind, number>;
  /** Kinds the lists hardly have here. */
  unlisted?: readonly CountedKind[];
}

/** The last answers by shape: a warning that's opened again, or comes again with the next look at the feed, has them at once. */
const answers = new Map<string, Counted>();
const KEEP = 20;
/** No answer by then counts as none. */
const TIMEOUT_MS = 20_000;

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
          const got = { people: r.people, places: countPlaces(r.places), unlisted: hardlyListed(area) };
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

export function Figures({ counted: { people, places, unlisted = [] } }: { counted: Counted }) {
  const t = useT();
  const { from, to } = listYears(LIST_YEARS);
  return (
    <section className="mt-3 border-t border-line pt-3">
      <p className="label">{t("In this warning")}</p>
      <p className="mt-0.5 text-[0.9375rem] leading-6 font-medium text-ink tabular">
        {people < 100
          ? t("Fewer than 100 people live here ({year} Census)", { year: PEOPLE_YEAR })
          : t("About {n} people live here ({year} Census)", { n: aboutPeople(people).toLocaleString(t.locale), year: PEOPLE_YEAR })}
      </p>
      <ul className="mt-1.5 space-y-1 text-[0.8125rem]">
        {COUNTED_KINDS.map((k) => (
          <li key={k} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink-2">{t(PLACE_KINDS[k].many)}</span>
            <span className="shrink-0 font-medium text-ink tabular">{places[k] ? t("{n} mapped", { n: places[k].toLocaleString(t.locale) }) : unlisted.includes(k) ? t("not on our lists") : t("none mapped")}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">
        {from === to ? t("Places from public lists of {year}: some may have closed or be missing.", { year: from }) : t("Places from public lists of {from} to {to}: some may have closed or be missing.", { from, to })} {t("Not every emergency room is listed.")} {t("Many mobile homes are not in a park.")}
      </p>
    </section>
  );
}
