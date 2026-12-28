"use client";

import { useOutlookRecord } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { FIRST_DAY } from "@/lib/auto-outlook/record-file";
import { useT } from "@/lib/i18n/use-t";
import { rich } from "../daily/rich";
import { OutsideLink } from "../news/outside-link";
import { ErrorNote, Skeleton } from "../ui/misc";
import { Section, Sections } from "../ui/section";
import { byHours, byPlace, bySize, compared, dateText, earlierText, gapsText, missed, oldText, restsOn, soFar, uncountedText, type Cell, type Version } from "./outlook-record-text";

const LINK = "text-ink underline underline-offset-2";
const TEXT = "max-w-[68ch] text-[0.9375rem] leading-[1.375rem] text-ink";
const REPO = "https://github.com/KingCreeper531/StormCentral";

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: { name: string; cells: Cell[] }[] }) {
  return (
    // With very large text it scrolls in its own box, not the page.
    <div className="overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="w-full text-[0.875rem] leading-5">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line align-bottom">
            {head.map((h, i) => (
              <th key={i} scope="col" className={i ? "py-1.5 pl-3 text-right note font-normal" : "py-1.5 text-left note font-normal"}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.name} className="align-baseline">
              <th scope="row" className="py-2 text-left font-normal text-ink-2">{r.name}</th>
              {r.cells.map((c, i) => (
                <td key={i} className="py-2 pl-3 text-right text-ink tabular">
                  {c.main}
                  {c.under && <span className="block note whitespace-nowrap tabular">{c.under}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function List({ title, rows }: { title: string; rows: { name: string; value: string }[] }) {
  return (
    <div className="mt-4">
      <h3 className="note">{title}</h3>
      <ul className="mt-1 divide-y divide-line border-y border-line">
        {rows.map((r) => (
          <li key={r.name} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-[0.9375rem] leading-5">
            <span className="text-ink-2">{r.name}</span>
            <span className="text-ink tabular">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Results({ v }: { v: Version }) {
  const t = useT();
  const fmt = useFormat();
  const m = missed(v, t);
  const places = byPlace(v);
  return (
    <>
      {/* What it missed comes before what it got right (outlook/RECORD.md). */}
      <Section title={t("What it missed")}>
        {m.lines.map((l) => (
          <p key={l} className={`${TEXT} mb-1 font-semibold`}>{l}</p>
        ))}
        <List title={t("Reports outside every area, by kind")} rows={m.kinds} />
        {m.days.length > 0 && <List title={t("The days with the most reports outside, and their share of that day")} rows={m.days} />}
      </Section>
      <Section title={t("Beside a simple rule and the test")} subtitle={t("of 100, with the 90% range")}>
        <Table caption={t("Beside a simple rule and the test")} head={[t("What is counted"), t("This outlook"), t("In the test"), t("Simple rule"), t("In the test")]} rows={compared(v, t, fmt.distanceKm(40))} />
        <p className="mt-3 max-w-[68ch] note">{t("The simple rule draws where the weather model's own storms rotate. Drawing more ground finds more reports and gets more areas right, so the last two rows belong to the first two.")}</p>
      </Section>
      <Section title={t("By the size of the area")} subtitle={t("of 100 areas, those with a severe report")}>
        <Table caption={t("By the size of the area")} head={[t("Size"), t("Areas"), t("With a report"), t("In the test")]} rows={bySize(v, t, fmt.units.distance)} />
        <p className="mt-3 max-w-[68ch] note">{t("A very large area almost always has a report somewhere. That alone doesn't make it good.")}</p>
      </Section>
      {places.length > 0 && (
        <Section title={t("The chance for one place")} subtitle={t("of 100, a report within {distance}", { distance: fmt.distanceKm(40) })}>
          <Table caption={t("The chance for one place")} head={[t("The text said"), t("It came")]} rows={places.map((p) => ({ name: String(p.said), cells: [{ main: String(p.was) }] }))} />
        </Section>
      )}
      <Section title={t("By the hour of the model run")} subtitle={t("of 100, with the 90% range")}>
        <Table caption={t("By the hour of the model run")} head={[t("Hours"), t("Areas with a severe report"), t("Severe reports inside an area")]} rows={byHours(v, t)} />
      </Section>
    </>
  );
}

function Rules({ v, uncounted }: { v: Version | undefined; uncounted: readonly string[] }) {
  const t = useT();
  const gaps = [v && gapsText(v, t), uncountedText(uncounted, t)].filter((x) => !!x) as string[];
  const rules = [
    t("Every outlook that was published is counted, the ones without an area too. The rules were written before the first day."),
    t("Severe reports are tornadoes, hail of 1 inch or more, thunderstorm gusts of 58 mph or more and thunderstorm wind damage in the lower 48 states, collected by the National Weather Service."),
    t("An area is right when at least one report falls inside it, 2 to 7 hours after the time of its model run. A report counts once for every outlook whose hours it falls in, about five."),
    t("An outlook that went out more than 2 hours after the time of its model run isn't counted: storms could have come before it."),
    t("A day is counted three days after it ends, and again until the tenth day, because damage is often reported late."),
    t("The 90% range comes from drawing whole days again, 1,000 times. Outlooks an hour apart are nearly the same and prove nothing twice."),
    t("If after 30 days with areas the whole range of either main number is under 50 of 100, the experiment has failed."),
    t("Fewer storms are reported at night and where few people live, so some misses and hits are never known."),
    t("A map without an area never meant that there was no danger."),
    ...gaps,
  ];
  return (
    <Section title={t("How we count")}>
      <ul className="max-w-[68ch] list-disc space-y-1.5 pl-5 text-[0.90625rem] leading-[1.3125rem] text-ink-2">
        {rules.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <p className="mt-3 max-w-[68ch] note">
        {rich(t("Reports: the National Weather Service's local storm reports, from the {iem}. {rules} and {files}."), {
          iem: <OutsideLink href="https://mesonet.agron.iastate.edu/" className={LINK}>Iowa Environmental Mesonet</OutsideLink>,
          rules: <OutsideLink href={`${REPO}/blob/main/outlook/RECORD.md`} className={LINK}>{t("All the rules")}</OutsideLink>,
          files: <OutsideLink href={`${REPO}/tree/outlook-record-data`} className={LINK}>{t("every saved outlook")}</OutsideLink>,
        })}
      </p>
    </Section>
  );
}

/** How the automatic storm outlook did against what was reported, by the rules in outlook/RECORD.md. */
export function OutlookRecordPage() {
  const t = useT();
  const now = useNow();
  const { data: r, error } = useOutlookRecord();
  if (error && !r) return <ErrorNote error={error} what="the record" />;
  if (!r)
    return (
      <div aria-busy>
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-5 h-72 w-full" />
      </div>
    );
  const [v, ...earlier] = r.versions;
  const old = oldText(r.made, now, t);
  return (
    <>
      {v?.stop && <p className={`${TEXT} mb-3 font-semibold`}>{t("By the rules written before the first day, this experiment failed in real use on {day}.", { day: dateText(v.stop, t) })}</p>}
      <p className="mb-2 text-lg leading-6 font-[650] tracking-[-0.012em] text-ink">{t("We've been counting since {day}.", { day: dateText(v?.since ?? FIRST_DAY, t) })}</p>
      {old && <p role="status" className={`${TEXT} mb-2 font-semibold`}>{old}</p>}
      {v && <p className={`${TEXT} mb-2`}>{restsOn(v, t)}</p>}
      {!v?.shares && soFar(v, t).map((l) => <p key={l} className={`${TEXT} mb-2`}>{l}</p>)}
      <Sections cols="lg" className={v?.shares ? "mt-5 lg:grid-cols-2" : "mt-5"}>
        {v?.shares && <Results v={v} />}
        {earlier.length > 0 && (
          <Section title={t("Earlier versions")}>
            <ul className={`${TEXT} space-y-1.5`}>
              {earlier.map((e) => (
                <li key={e.formula}>{earlierText(e, t)}</li>
              ))}
            </ul>
          </Section>
        )}
        <Rules v={v} uncounted={r.uncounted} />
      </Sections>
    </>
  );
}
