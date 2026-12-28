"use client";

import { Radio } from "lucide-react";
import { useState } from "react";
import { canadaColor } from "@/lib/canada";
import { openEnded, startsAt, whenLine, whenText } from "@/lib/alert-when";
import { lacksOutline, tagLabel } from "@/lib/alerts";
import { useAppStore } from "@/store/app-store";
import { firstPlace } from "@/lib/first-place";
import type { WeatherAlert } from "@/lib/api/types";
import type { AlertReports } from "@/lib/alert-reports";
import type { PlaceZone } from "@/lib/clock";
import type { Translator } from "@/lib/i18n/core";
import { alertName, tagsBeside } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { floodLevel } from "@/lib/alerting/told";
import { useFormat } from "@/hooks/use-format";
import { EmptyState } from "../ui/empty-state";

/** "25 min left", "Starts in 6 h" for one that hasn't begun. */
function timeLeft(a: WeatherAlert, now: number, t: Translator, timeZone: PlaceZone): string {
  const start = startsAt(a, now);
  if (start != null) {
    const wait = Math.max(1, Math.round((start - now) / 60_000));
    return wait < 60 ? t("Starts in {n} min", { n: wait }) : wait < 48 * 60 ? t("Starts in {n} h", { n: Math.round(wait / 60) }) : t("Starts in {n} d", { n: Math.round(wait / 1440) });
  }
  if (openEnded(a)) return whenLine(a, timeZone, now, t);
  const min = Math.round((Date.parse(a.ends ?? a.expires) - now) / 60_000);
  // Without an end that can be read.
  if (Number.isNaN(min)) return "";
  // Long over by this clock and still in effect: that clock is wrong, and its end says enough.
  if (min < -2) return whenLine(a, timeZone, now, t);
  if (min <= 0) return t("Ending");
  if (min < 60) return t("{n} min left", { n: min });
  const h = Math.floor(min / 60);
  return h >= 24 ? t("{n} d left", { n: Math.round(h / 24) }) : t("{h} h {m} min left", { h, m: min % 60 });
}

/** Longer than any tap takes. */
const HOLD_MS = 2000;

/**
 * Every warning as a square tile: hazard colour, event, area and time left,
 * plus what NWS storm reports (spotters, chasers, emergency managers) say
 * inside its polygon. The place always shows, and the name and the tag show whole: with larger
 * text there are fewer tiles in a row, and a tile grows taller than square.
 */
export function WarningSquares({
  items: all,
  reportsFor,
  selectedId,
  onSelect,
  now,
  timeZone,
  emptyTitle,
}: {
  items: WeatherAlert[];
  reportsFor: (a: WeatherAlert) => AlertReports;
  selectedId: string | null;
  onSelect: (a: WeatherAlert) => void;
  now: number;
  timeZone: PlaceZone;
  emptyTitle: string;
}) {
  const fmt = useFormat();
  const t = useT();
  const near = useAppStore((s) => s.location);
  // What is under a finger doesn't change: the squares stay as they are from the press until its click has come.
  const [held, hold] = useState<WeatherAlert[] | null>(null);
  const items = held ?? all;
  const press = () => {
    const now = [...items];
    hold(now);
    // Unless another press holds them by then.
    setTimeout(() => hold((held) => (held === now ? null : held)), HOLD_MS);
  };
  if (!items.length) return <EmptyState title={emptyTitle} />;
  return (
    // As many columns as the panel's own width and the text size allow: two at least, unless the text is so large that
    // "Tornado Warning" wouldn't fit in half the panel.
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.375rem),1fr))] gap-2 p-3" aria-label={t("Warnings")} onPointerDown={press}>
      {items.map((a) => {
        const r = reportsFor(a);
        const event = alertName(t.lang, a);
        const worst = r.tornadoes ? t.plural(r.tornadoes, "{n} tornado", "{n} tornadoes") : r.maxHailIn ? t("{size} hail", { size: fmt.precip(r.maxHailIn * 25.4) }) : r.maxWindMph ? t("{speed} wind", { speed: fmt.wind(r.maxWindMph * 0.44704) }) : null;
        const selected = selectedId === a.id;
        // Canada's color is its word for how bad it will be; a river's flood has its step.
        const [first] = tagsBeside(a);
        const tag = first ? tagLabel(first) : (canadaColor(a) ?? [null, "Moderate flooding", "Major flooding"][floodLevel(a)]);
        return (
          // The square is the least it is: a tile with more to say is taller, with the others in its row.
          <li key={a.id} className="grid min-w-0 before:col-start-1 before:row-start-1 before:pb-[100%] before:content-['']">
            <button
              type="button"
              onClick={() => onSelect(a)}
              aria-current={selected ? "true" : undefined}
              title={[event, whenText(a, timeZone, now, t)].filter(Boolean).join(" ")}
              className={cn(
                "relative col-start-1 row-start-1 flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border p-2 text-left transition-colors",
                selected ? "border-accent" : "border-line hover:border-line-strong",
              )}
              style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${a.color} 30%, var(--color-surface-1)) 0%, var(--color-surface-1) 75%)` }}
            >
              <span className="absolute inset-x-0 top-0 h-1" style={{ background: a.color }} aria-hidden />
              <span className="mt-1 text-[0.8125rem] leading-[0.9375rem] font-semibold [overflow-wrap:anywhere] text-ink">{event}</span>
              {tag && <span className="mt-0.5 text-[0.625rem] leading-[0.8125rem] font-medium tracking-wide text-ink-2 uppercase">{t(tag)}</span>}
              <span className="mt-auto line-clamp-2 pt-0.5 text-[0.6875rem] leading-[0.875rem] text-ink-2">{firstPlace(a, near, t)}</span>
              {lacksOutline(a) && <span className="text-[0.6875rem] leading-[0.875rem] text-ink-2">{t("no outline")}</span>}
              <span className="text-[0.6875rem] leading-[0.875rem] text-ink-3 tabular">{timeLeft(a, now, t, timeZone)}</span>
              {r.reports.length > 0 && (
                <span className="mt-0.5 flex min-w-0 items-start gap-1 text-[0.6875rem] leading-[0.875rem] font-medium text-ink tabular">
                  <Radio className="mt-px size-3 shrink-0 text-accent" aria-hidden />
                  <span>
                    {t.plural(r.reports.length, "{n} report", "{n} reports")}
                    {worst && `, ${worst}`}
                  </span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
