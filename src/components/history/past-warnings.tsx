"use client";

import { ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { usePastWarnings } from "@/hooks/later-queries";
import { useFocusAfter } from "@/hooks/use-focus-after";
import { KINDS, PAST_KINDS, daysByYear, totalOf, type PastDay, type PastKind } from "@/lib/feeds/past-warnings-parse";
import { FIRST_DATE } from "@/lib/feeds/storm-history-parse";
import type { Translator } from "@/lib/i18n/core";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { Section } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { trueNow } from "@/lib/feeds/true-time";

const SINCE = FIRST_DATE.slice(0, 4);
/** So many days are listed at first, and with each "Show more". */
const PAGE = 12;

/** "Mon, May 6, 2024" for a storm day, which is a date and not a moment. */
const dayName = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(Date.parse(`${date}T12:00:00Z`));

/** The kinds' short names, for the buttons that pick one. */
const SHORT: Record<PastKind, string> = { TO: "Tornado", SV: "Severe thunderstorm", FF: "Flash flood", EW: "Extreme wind", SQ: "Snow squall", DS: "Dust storm" };

/** "2 × Tornado Warning, Flash Flood Warning" */
const kindsOf = (d: PastDay, t: Translator) => KINDS.filter((k) => d.counts[k]).map((k) => ({ k, text: d.counts[k]! > 1 ? `${eventName(t.lang, PAST_KINDS[k])} ×${d.counts[k]}` : eventName(t.lang, PAST_KINDS[k]) }));

/** Every day since 2008 with a storm warning that covered the place: how many, by year, and a list that opens a day's report. */
export function PastWarnings({ place, picked, onPick }: { place: { lat: number; lon: number; label: string }; /** The day whose report is open. */ picked?: string; onPick: (date: string) => void }) {
  const t = useT();
  const past = usePastWarnings(place);
  return (
    <Section title={t("Warnings here since {year}", { year: SINCE })} subtitle={place.label}>
      {past.isPending ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : past.isError ? (
        <div className="space-y-2">
          <ErrorNote error={past.error} what="the past warnings" />
          <Button size="sm" variant="secondary" onClick={() => void past.refetch()}>
            {t("Try again")}
          </Button>
        </div>
      ) : (
        <Days key={`${place.lat},${place.lon}`} days={past.data.days} picked={picked} onPick={onPick} />
      )}
    </Section>
  );
}

function Days({ days, picked, onPick }: { days: readonly PastDay[]; picked?: string; onPick: (date: string) => void }) {
  const t = useT();
  const [kind, setKind] = useState<PastKind | "all">("all");
  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);
  const focusOn = useFocusAfter(box);
  if (!days.length)
    return (
      <p className="text-sm text-ink-2">
        {t("No tornado, severe thunderstorm or flash flood warning has covered this place since {year}. The archive only has warnings from the US National Weather Service.", { year: SINCE })}
      </p>
    );

  const there = KINDS.filter((k) => totalOf(days, k) > 0);
  const listed = kind === "all" ? days : days.filter((d) => d.counts[kind]);
  const lastTornado = days.find((d) => d.counts.TO);
  const total = totalOf(days);
  return (
    <div ref={box}>
      <p className="text-[0.9375rem] leading-relaxed text-ink">
        {total === 1 ? t("One storm warning covered this place.") : t.plural(days.length, "{total} storm warnings covered this place, all on one day.", "{total} storm warnings covered this place, on {n} days.", { total })}{" "}
        {lastTornado ? t("The last tornado warning was on {date}.", { date: dayName(lastTornado.date, t.locale) }) : t("None was a tornado warning.")}
      </p>
      {there.length > 1 && (
        <Segmented
          className="mt-3"
          size="sm"
          ariaLabel={t("Kind of warning")}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setShown(PAGE);
          }}
          options={[{ value: "all" as const, label: `${t("All")} ${total}` }, ...there.map((k) => ({ value: k, label: `${t(SHORT[k])} ${totalOf(days, k)}` }))]}
        />
      )}
      <Years days={days} kind={kind === "all" ? undefined : kind} />
      <ul className="-mx-1 mt-4 divide-y divide-line border-t border-line">
        {listed.slice(0, shown).map((d) => (
          <li key={d.date}>
            <button
              type="button"
              onClick={() => onPick(d.date)}
              aria-current={d.date === picked || undefined}
              className={cn("flex min-h-11 w-full items-center gap-3 px-1 py-2 text-left hover:bg-surface-2", d.date === picked && "bg-surface-2")}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink tabular">{dayName(d.date, t.locale)}</span>
                <span className="block note">
                  {kindsOf(d, t).map(({ k, text }, i) => (
                    <span key={k}>
                      {i > 0 && ", "}
                      <span className={cn(k === "TO" && "font-medium text-nogo")}>{text}</span>
                    </span>
                  ))}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-2" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {listed.length > shown && (
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={(e) => {
            setShown((n) => n + 4 * PAGE);
            // With nothing left the button goes: on to the first of the days it brought.
            if (listed.length <= shown + 4 * PAGE) focusOn(e, `li:nth-child(${shown + 1}) > button`);
          }}
        >
          {t("Show more ({n} left)", { n: listed.length - shown })}
        </Button>
      )}
      <p className="mt-3 note">
        {t("A warning covers an area, so not every one of these storms hit this spot. Pick a day for its hail estimate, reports nearby and radar. Early morning counts with the evening before.")}
      </p>
    </div>
  );
}

/** How many days a year had a warning. One color: the kind is picked above. */
function Years({ days, kind }: { days: readonly PastDay[]; kind?: PastKind }) {
  const t = useT();
  const thisYear = new Date(trueNow()).getUTCFullYear();
  const years = daysByYear(days, thisYear, kind);
  const most = years.reduce((a, b) => (b.days > a.days ? b : a));
  const top = Math.max(1, most.days);
  return (
    <figure className="mt-4">
      <figcaption className="note">{t("Days with a warning, by year")}</figcaption>
      <div className="mt-1.5 flex h-24 items-end gap-0.5 border-b border-line-strong" aria-hidden>
        {years.map((y) => (
          <div key={y.year} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${y.year}: ${t.plural(y.days, "{n} day", "{n} days")}`}>
            {y === most && y.days > 0 && <span className="text-xs leading-4 font-medium text-ink tabular">{y.days}</span>}
            <div className="w-full max-w-7 rounded-t-[4px] bg-accent" style={{ height: y.days ? `max(3px, calc(${y.days / top} * (100% - 1.125rem)))` : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.78125rem] text-ink-2 tabular" aria-hidden>
        <span>{years[0]!.year}</span>
        <span>{t("{year} so far", { year: thisYear })}</span>
      </div>
      <table className="sr-only">
        <caption>{t("Days with a warning, by year")}</caption>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}>
              <th scope="row">{y.year === thisYear ? t("{year} so far", { year: y.year }) : y.year}</th>
              <td>{y.days}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
