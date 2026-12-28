"use client";

import { useState } from "react";
import { useForecastRecord } from "@/hooks/use-forecast-record";
import { useIn48 } from "@/hooks/use-in48";
import { useFormat } from "@/hooks/use-format";
import { CHANGES, ENOUGH, sumLeads, whoWasCloser, type ForecastRecord, type Lead, type Measure } from "@/lib/forecast-record";
import { measuredFrom } from "@/lib/measured-from";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { fToC } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { rich } from "../daily/rich";
import { OutsideLink } from "../news/outside-link";
import { ErrorNote, Skeleton } from "../ui/misc";
import { useOpenMeteoLinks } from "../ui/open-meteo-links";
import { Figure, FIGURES, Section, Sections } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { dayText, percent } from "./record-text";
import { about30Text, closerText, rowText, shareText } from "./record-text-more";

const LINK = "text-ink underline underline-offset-2";
const OURS = "var(--color-series-1)";
const NWS = "var(--color-series-2)";

function Key() {
  const t = useT();
  return (
    <p aria-hidden className="mb-3 flex flex-wrap gap-x-5 gap-y-1 note text-ink">
      {([[OURS, t("Storm Central")], [NWS, t("National Weather Service")]] as const).map(([color, name]) => (
        <span key={name} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-[2px] forced-colors:border" style={{ background: color }} />
          {name}
        </span>
      ))}
    </p>
  );
}

function Bar({ share, color }: { share: number; color: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 min-w-0 flex-1">
        <span className="block h-full rounded-r-[3px] forced-colors:border" style={{ width: `${share}%`, background: color }} />
      </span>
      <span className="w-[2.75em] shrink-0 text-right font-semibold text-ink tabular">{share}%</span>
    </span>
  );
}

/** A pair of bars for each day ahead, from nothing to all of the forecasts. Every bar has its figure, and every pair its words for screen readers. */
function Bars({ leads, what, label }: { leads: readonly Lead[]; what: Measure; label: string }) {
  const t = useT();
  return (
    <ol aria-label={label} className="@container grid grid-cols-[minmax(0,1fr)] gap-y-3 text-[0.8125rem] leading-[1.125rem]">
      {leads.map((l, i) => {
        const day = i === 0 ? t("Tomorrow") : t("{n} days ahead", { n: i + 1 });
        const known = l.n >= ENOUGH;
        const text = known ? rowText(l, i, what, t) : t("{day}: not enough days counted yet", { day });
        return (
          <li key={i} title={text} className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-1 @[16rem]:grid-cols-[6.75rem_minmax(0,1fr)]">
            <span className="sr-only">{text}</span>
            <span aria-hidden className="text-ink-2">{day}</span>
            <span aria-hidden className="grid gap-y-0.5">
              {known ? (
                <>
                  <Bar share={percent(l.ours[what], l.n)} color={OURS} />
                  {l.nws ? <Bar share={percent(l.nws[what], l.n)} color={NWS} /> : <span className="note">{t("The Weather Service's forecast rarely reaches that far.")}</span>}
                </>
              ) : (
                <span className="note">{t("Not enough days yet")}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Closer({ leads, what }: { leads: readonly Lead[]; what: Measure }) {
  const t = useT();
  return (
    <div className="mb-4 text-[0.9375rem] leading-[1.375rem] font-semibold text-ink">
      {closerText(whoWasCloser(leads, what, ENOUGH), t).map((s) => (
        <p key={s}>{s}</p>
      ))}
    </div>
  );
}

type Near = ForecastRecord["near"];

/** The bars below go seven days ahead: these lines have to say that they are about tomorrow. */
const TOMORROW: Record<Measure, string> = {
  high: "Tomorrow's high: we {k} of {n} days, the Weather Service {m}",
  low: "Tomorrow's low: we {k} of {n} days, the Weather Service {m}",
  rain: "Rain tomorrow: we {k} of {n} days, the Weather Service {m}",
};

/** Tomorrow's figure at each of the nearest airports, in days: they are few enough to count. */
function Airports({ near, what }: { near: Near; what: Measure }) {
  const t = useT();
  const fmt = useFormat();
  return (
    <ul className="mb-5 divide-y divide-line border-y border-line">
      {near.map((a) => {
        const l = a.leads[0]!;
        return (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
            <span className="min-w-0 text-[0.9375rem] leading-5 text-ink">
              {a.name}, {a.state} <span className="note">{fmt.distanceKm(a.distanceKm)}</span>
            </span>
            <span className="note text-ink tabular">
              {l.n >= ENOUGH && l.nws
                ? t(TOMORROW[what], { k: l.ours[what], m: l.nws[what], n: l.n })
                : t.plural(l.n, "{n} day counted so far", "{n} days counted so far")}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The high or low for tomorrow that we missed by the most in these 30 days, with what the other one said. */
function Worst({ near }: { near: Near }) {
  const t = useT();
  const fmt = useFormat();
  const off = (a: Near[number]) => (a.worst ? Math.abs(a.worst.ours - a.worst.measured) : -1);
  const a = near.reduce((x, y) => (off(y) > off(x) ? y : x));
  const w = a.worst;
  if (!w) return null;
  const temp = (f: number) => fmt.temp(fToC(f));
  const vars = { day: dayText(w.day, t), place: a.name };
  return (
    <Section title={t("Our worst miss near you")}>
      <p className="mb-3 text-[0.9375rem] leading-[1.375rem] text-ink">
        {w.what === "high" ? t("The high on {day} at {place}, as said the day before.", vars) : t("The low on {day} at {place}, as said the day before.", vars)}
      </p>
      <div className={FIGURES}>
        <Figure label={t("We said")} value={temp(w.ours)} />
        <Figure label={t("Weather Service")} value={temp(w.nws)} />
        <Figure label={t("It was")} value={temp(w.measured)} />
      </div>
    </Section>
  );
}

function Rules({ r }: { r: ForecastRecord }) {
  const t = useT();
  const { units } = useFormat();
  const links = useOpenMeteoLinks(LINK);
  const gaps = r.gaps.map((g) => dayText(g.day, t));
  const rules = [
    t("Once a day, in the morning, a program saves what this app says for the days ahead at {n} airports, and what the National Weather Service says for the same places. Two days after each day it reads what was measured there.", { n: r.places }),
    units.temp === "F"
      ? t("A high or low was close when it was within 3°. A day is the airport's calendar day.")
      : t("A high or low was close when it was within 3 °F, which is 1.7 °C. A day is the airport's calendar day."),
    t("A chance of 50% or more counts as saying it will rain. Rain is 0.01 inch or more, melted snow too."),
    t("Only days on which we, the Weather Service and the measurement are all there count, so both are judged by the same days. Nothing is filled in."),
    t("A report more than 25 °F from both forecasts for tomorrow is taken as broken and left out."),
    t("One is called closer only when its share is at least two points higher and the difference is larger than chance gives in 19 of 20 cases. Otherwise it says about the same."),
    t("About 30% is 25 to 34%."),
    ...(r.changes ?? []).flatMap((c) => (CHANGES[c.formula] ? [t(CHANGES[c.formula]!, { day: dayText(c.day, t) })] : [])),
    ...(gaps.length ? [t("No forecast could be saved on these days: {days}.", { days: new Intl.ListFormat(t.locale).format(gaps) })] : []),
  ];
  return (
    <Section title={t("How we count")}>
      <ul className="max-w-[68ch] list-disc space-y-1.5 pl-5 text-[0.90625rem] leading-[1.3125rem] text-ink-2">
        {rules.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <p className="mt-3 max-w-[68ch] note">
        {rich(t("Measured: the National Weather Service's daily climate reports, collected by the {iem}. Our forecast: {openMeteo}, {licence}, with NOAA's National Blend; combined and adjusted by Storm Central. {files}"), {
          iem: <OutsideLink href="https://mesonet.agron.iastate.edu/" className={LINK}>Iowa Environmental Mesonet</OutsideLink>,
          openMeteo: links.openMeteo,
          licence: links.licence,
          files: <OutsideLink href="https://github.com/KingCreeper531/StormCentral/tree/forecast-record-data" className={LINK}>{t("Every saved number")}</OutsideLink>,
        })}
      </p>
    </Section>
  );
}

/** How close the forecast was: near the place and in the whole country, beside the Weather Service's. */
export function RecordPage() {
  const t = useT();
  const { units } = useFormat();
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  const inside = useIn48(loc);
  const { data: r, error } = useForecastRecord();
  const [what, setWhat] = useState<Measure>("high");
  if (hydrated && inside === false) return <p className="text-[0.9375rem] text-ink">{t("We only count this in the 48 connected states. Pick a place there to see it.")}</p>;
  if (error && !r) return <ErrorNote error={error} what="the record" />;
  if (!r)
    return (
      <div aria-busy>
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-5 h-72 w-full" />
      </div>
    );
  if (!r.since) return <p className="text-[0.9375rem] text-ink">{t("We haven't started counting yet.")}</p>;

  const share = shareText(what, t, units.temp);
  const near = measuredFrom(r.near, loc);
  const together = sumLeads(near.map((a) => a.leads));
  const started = r.days >= ENOUGH;
  const nearCounted = near.some((a) => (a.leads[0]?.n ?? 0) >= ENOUGH);
  const about30 = about30Text(r.about30, t);
  const since = t("We've been counting since {day}.", { day: dayText(r.since, t) });
  return (
    <>
      {!started ? (
        <p className="mb-5 text-lg leading-6 font-[650] tracking-[-0.012em] text-ink">
          {since} {t("The first results come once {n} days are counted.", { n: ENOUGH })}
        </p>
      ) : (
        <>
          <Segmented<Measure>
            className="mb-4"
            ariaLabel={t("What to compare")}
            value={what}
            onChange={setWhat}
            options={[{ value: "high", label: t("Highs") }, { value: "low", label: t("Lows") }, { value: "rain", label: t("Rain or not") }]}
          />
          <Key />
        </>
      )}
      <Sections cols="lg" className={cn(started && "lg:grid-cols-2")}>
        {started && (
          <>
            <Section title={t("Near you")} subtitle={share}>
              {near.length ? (
                <>
                  <Airports near={near} what={what} />
                  {nearCounted && (
                    <>
                      <Closer leads={together} what={what} />
                      <Bars leads={together} what={what} label={`${t("Near you")}: ${share}`} />
                    </>
                  )}
                </>
              ) : (
                <p className="note">{t("None of the airports we count is within 100 miles of here.")}</p>
              )}
            </Section>
            <Section title={t("The whole country")} subtitle={share}>
              <Closer leads={r.country} what={what} />
              <Bars leads={r.country} what={what} label={`${t("The whole country")}: ${share}`} />
              {about30 && <p className="mt-4 text-[0.9375rem] leading-[1.375rem] text-ink">{about30}</p>}
              <p className="mt-4 note">{t("{n} airports, the last {days} days measured, up to {day}. {since}", { n: r.places, days: r.days, day: dayText(r.last ?? r.since, t), since })}</p>
            </Section>
          </>
        )}
        {nearCounted && <Worst near={near} />}
        {!started && near.length > 0 && (
          <Section title={t("The airports near you")}>
            <Airports near={near} what={what} />
          </Section>
        )}
        <Rules r={r} />
      </Sections>
    </>
  );
}

