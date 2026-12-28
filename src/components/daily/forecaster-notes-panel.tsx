"use client";

import { Newspaper } from "lucide-react";
import { useForecasterNotes } from "@/hooks/later-queries";
import type { AfdSection } from "@/lib/afd";
import { useT } from "@/lib/i18n/use-t";
import { agoInText } from "@/lib/time";
import { Skeleton } from "../ui/misc";
import { Chapter, Folds, HEAD_LINK, type PanelProps } from "./chapter";

const SUMMARY_LABEL = { "key-messages": "Key messages", synopsis: "The big picture", discussion: "Latest thinking" } as const;

function Section({ s }: { s: AfdSection }) {
  const t = useT();
  return (
    <section className="mt-4 first:mt-0">
      <h3 className="text-[0.9375rem] leading-5 font-semibold text-ink">
        {t(s.title)}
        {s.period && <span className="font-normal text-ink-2">, {s.period}</span>}
      </h3>
      {s.paragraphs.map((p, i) => (
        <p key={i} className="mt-1.5 max-w-[68ch] text-[0.90625rem] leading-[1.375rem] text-ink-2">
          {p}
        </p>
      ))}
    </section>
  );
}

/**
 * The local NWS forecasters' own discussion (Area Forecast Discussion):
 * their key messages up front, the full reasoning, the parts for pilots,
 * boats and fires, and a jargon decoder folded away. US only; renders
 * nothing elsewhere.
 */
export function ForecasterNotesPanel({ now, className, fold }: PanelProps & { now: number }) {
  const t = useT();
  const q = useForecasterNotes();
  const d = q.data;
  if (q.isError && !d) return null;
  if (!d)
    return (
      <Chapter name={t("Forecaster notes")} subtitle={t("National Weather Service")} aria-busy="true" className={className} fold={fold} icon={Newspaper} line={t("Loading…")}>
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="mt-2 h-4 w-4/5" />
        <Skeleton className="mt-2 h-4 w-3/5" />
      </Chapter>
    );

  const forecast = d.sections.filter((s) => !s.specialty);
  const specialty = d.sections.filter((s) => s.specialty);
  const issued = Date.parse(d.issued);
  const kind = d.summary?.kind;

  return (
    <Chapter
      name={t("Forecaster notes")}
      subtitle={`NWS ${d.officeName ?? d.office}${Number.isFinite(issued) ? `, ${agoInText(issued, now, t)}` : ""}`}
      className={className}
      fold={fold}
      icon={Newspaper}
      line={d.summary?.items[0] && (t.lang === "en" ? "" : `${t("In English:")} `) + d.summary.items[0]}
      action={
        <a href={d.url} target="_blank" rel="noreferrer" className={HEAD_LINK}>
          {t("Original")}
        </a>
      }
    >
      {d.summary && (
        <>
          {/* Key messages need no name; anything else says what it is. */}
          {kind !== "key-messages" && <p className="note mb-1.5">{t(SUMMARY_LABEL[d.summary.kind])}</p>}
          <ul aria-label={t(SUMMARY_LABEL[d.summary.kind])}>
            {d.summary.items.map((item, i) => (
              <li key={i} className="relative pb-[0.5625rem] pl-4 text-[0.90625rem] leading-[1.3125rem] text-ink">
                <span aria-hidden className="absolute top-2 left-0 size-1.5 rounded-full bg-(--range)" />
                {item}
              </li>
            ))}
          </ul>
        </>
      )}
      {d.changes.length > 0 && (
        <p className="note mb-[0.5625rem]">
          <span className="font-semibold text-ink">{t("What's changed")}: </span>
          {d.changes.join(" ")}
        </p>
      )}

      <Folds
        className="mt-[3px]"
        items={[
          ...(forecast.length ? [{ id: "full", label: t("Full discussion"), body: forecast.map((s) => <Section key={s.id} s={s} />) }] : []),
          // "Aviation" with one of them, "Aviation, Marine, Fire weather" with three.
          ...(specialty.length ? [{ id: "more", label: specialty.map((s) => t(s.title)).join(", "), body: specialty.map((s) => <Section key={s.id} s={s} />) }] : []),
          ...(d.glossary.length
            ? [
                {
                  id: "jargon",
                  label: t.plural(d.glossary.length, "Jargon decoder, {n} term", "Jargon decoder, {n} terms"),
                  body: (
                    <dl className="grid gap-x-4 gap-y-2 text-[0.90625rem] leading-[1.375rem] sm:grid-cols-[minmax(0,max-content)_minmax(0,1fr)]">
                      {d.glossary.map((g) => (
                        <div key={g.term} className="contents">
                          <dt className="font-semibold text-ink">{g.term}</dt>
                          <dd className="text-ink-2">{t(g.meaning)}</dd>
                        </div>
                      ))}
                    </dl>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Chapter>
  );
}
