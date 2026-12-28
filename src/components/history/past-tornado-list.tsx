"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFocusAfter } from "@/hooks/use-focus-after";
import { useT } from "@/lib/i18n/use-t";
import { pointsAtHome, type PastTornado } from "@/lib/past-tornadoes/format";
import { knownTornadoes, KNOWN_FILE, NEAR_KM, tornadoesNear } from "@/lib/past-tornadoes/load";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import Link from "../ui/link";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { measured, ratingName, recordComplete, tornadoName, tornadoWords } from "./past-tornado-words";

/** So many are listed at first, and with each "Show more". */
const PAGE = 10;

function Row({ x, file, km }: { x: PastTornado; file: string; km?: number }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const w = tornadoWords(x, t, units);
  const name = tornadoName(x, t);
  const known = measured(x);
  return (
    <li>
      <Link href={`/history/tornado?f=${file}&i=${x.i}`} className="flex min-h-11 w-full items-center gap-3 px-1 py-2 hover:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink tabular">
            {w.date}, {name}
          </span>
          <span className="block note tabular">
            {[x.r < 0 ? t("Couldn't be rated") : ratingName(x, t), known.length && t("{length} long", { length: w.length }), known.width && t("{width} wide", { width: w.width(x.w) }), km != null && !pointsAtHome(x) && (km < 0.8 ? t("came through here") : t("{distance} from here", { distance: formatters(units).distanceKm(km) }))]
              .filter(Boolean)
              .join(", ")}
          </span>
          {!x.path && <span className="block note">{pointsAtHome(x) ? t("Too short to show on a map") : t("No surveyed path in the archive")}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-ink-2" aria-hidden />
      </Link>
    </li>
  );
}

const LIST = "-mx-1 mt-3 divide-y divide-line border-y border-line";

/** Tornadoes near a place since 2008, and a short list of well-known ones. */
export default function PastTornadoList({ place }: { place: { lat: number; lon: number } }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);
  const focusOn = useFocusAfter(box);
  const near = useQuery({ queryKey: ["past-tornadoes", place.lat, place.lon], queryFn: () => tornadoesNear(place), staleTime: Infinity, networkMode: "always", retry: 1 });
  const known = useQuery({ queryKey: ["past-tornadoes", "known"], queryFn: knownTornadoes, staleTime: Infinity, networkMode: "always", retry: 1 });
  // The button that asked for this is gone: the keyboard goes on here.
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const reach = formatters(units).distanceKm(NEAR_KM);
  const list = near.data;
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <div role="status">
        {list && (
          <p className="text-[0.9375rem] leading-relaxed text-ink">
            {list.length ? t.plural(list.length, "One tornado in the official record came within {distance} since 2008.", "{n} tornadoes in the official record came within {distance} since 2008.", { distance: reach }) : t("No tornado in the official record came within {distance} since 2008. The record covers the United States and is complete only up to {month}.", { distance: reach, month: recordComplete(t) })}
          </p>
        )}
      </div>
      {near.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : near.isError ? (
        <div className="space-y-2">
          <ErrorNote error={near.error} what="the past tornadoes" />
          <Button size="sm" onClick={() => void near.refetch()}>{t("Try again")}</Button>
        </div>
      ) : (
        !!list?.length && (
          <>
            <ul className={LIST}>
              {list.slice(0, shown).map((n) => (
                <Row key={n.tornado.i} x={n.tornado} file={n.file} km={n.km} />
              ))}
            </ul>
            {list.length > shown && (
              <Button
                size="sm"
                className="mt-3"
                onClick={(e) => {
                  setShown((n) => n + 4 * PAGE);
                  if (list.length <= shown + 4 * PAGE) focusOn(e, `li:nth-child(${shown + 1}) > a`);
                }}
              >
                {t("Show more ({n} left)", { n: list.length - shown })}
              </Button>
            )}
            <p className="mt-3 note">{t("The record is complete only up to {month}. Newer ones may be missing.", { month: recordComplete(t) })}</p>
          </>
        )
      )}
      {!!known.data?.length && (
        <>
          <h3 className="mt-6 text-base font-[650] text-ink">{t("Well-known tornadoes")}</h3>
          <ul className={LIST}>
            {known.data.map((x) => (
              <Row key={x.i} x={x} file={KNOWN_FILE} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
