"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { RiverSite } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { flowText, riverFlow, stageText } from "@/lib/river-words";
import { cn } from "@/lib/utils";
import { useFormat } from "@/hooks/use-format";
import { MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import { useMediaQuery } from "@/hooks/use-media-query";
import { TimeSeriesChart } from "../charts/time-series";
import { ErrorNote, Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import { Figure, FIGURES, Section } from "../ui/section";

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(0)}`;

/**
 * Nearby USGS gauges. Wide screens: list on the left, detail on the right.
 * Narrower screens: one column, with the detail opened directly under the
 * selected row so the selection and its readings stay together.
 */
export function Rivers({
  sites,
  selected,
  onSelect,
  error,
  loading,
  timeZone,
}: {
  sites: RiverSite[];
  selected: RiverSite | null;
  onSelect: (id: string) => void;
  error: unknown;
  loading: boolean;
  timeZone: string;
}) {
  const t = useT();
  const fmt = useFormat();
  const radiusKm = useAppStore((s) => s.radiusKm);
  const wide = useMediaQuery("(min-width: 64rem)");

  return (
    <Section title={t("Rivers near you")} subtitle={t("USGS real-time stream gauges")}>
      {error ? (
        <ErrorNote error={error} what="the river gauges" />
      ) : loading ? (
        <Skeleton className="h-40" />
      ) : !sites.length ? (
        <EmptyState title={t("No active stream gauges within {distance}", { distance: fmt.distanceKm(Math.min(MAX_GAUGE_RADIUS_KM, radiusKm)) })}>
          {t("USGS gauges cover the United States. Try a location near a river.")}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 border-t border-line lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-x-8 xl:gap-x-12">
          <ul aria-label={t("Stream gauges")} className="divide-y divide-line">
            {sites.map((s) => {
              const active = s.id === selected?.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(s.id)}
                    className={cn(
                      "relative grid min-h-[54px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-[var(--radius-control)] px-3 py-2 text-left transition-colors",
                      active ? "bg-surface-2 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-accent" : "hover:bg-surface-2",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold break-words text-ink">{s.name}</span>
                      <span className="note block tabular">{t("{distance} away", { distance: fmt.distanceKm(s.distanceKm) })}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-sm font-semibold whitespace-nowrap text-ink tabular">
                        {s.discharge ? flowText(s.discharge.latest, fmt.units.height, t.locale) : "—"}
                      </span>
                      {s.discharge?.change24h != null && <ChangeText v={s.discharge.change24h} />}
                    </span>
                  </button>
                  {active && !wide && (
                    <div className="px-3 pt-3 pb-4">
                      <RiverDetail site={s} timeZone={timeZone} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {wide && selected && (
            <div className="min-w-0 pt-4">
              <RiverDetail site={selected} timeZone={timeZone} showName />
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

/** 24 h discharge change: arrow + percentage; colour is only a secondary cue. */
function ChangeText({ v }: { v: number }) {
  const t = useT();
  const pct = Math.round(v * 100);
  if (pct === 0) return <span className="note block">{t("Steady")}</span>;
  const Icon = pct > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn("flex items-center justify-end gap-0.5 text-[0.84375rem] leading-[1.1875rem] whitespace-nowrap text-ink-2 tabular")}>
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="sr-only">{pct > 0 ? t("Up") : t("Down")}</span>
      {t("{pct}% in 24 h", { pct: Math.abs(pct) })}
    </span>
  );
}

function RiverDetail({ site, timeZone, showName = false }: { site: RiverSite; timeZone: string; showName?: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const q = site.discharge;
  const h = site.gageHeight;
  const unit = fmt.units.height;
  const flowUnit = riverFlow(0, unit).unit;
  return (
    <div className="min-w-0">
      {showName && <h3 className="text-[0.9375rem] leading-5 font-semibold text-ink">{site.name}</h3>}
      <p className={cn("font-mono text-sm text-ink-2", showName && "mt-0.5")}>USGS {site.id}</p>
      <div className={cn(FIGURES, "mt-3")}>
        <Figure
          label={t("Discharge")}
          value={q ? flowText(q.latest, unit, t.locale) : "—"}
          sub={q?.change24h != null ? t("{pct}% in 24 h", { pct: signed(q.change24h * 100) }) : undefined}
        />
        <Figure
          label={t("Gage height")}
          value={h ? stageText(h.latest, unit, t.locale) : "—"}
          sub={h?.delta24h != null ? t("{delta} in 24 h", { delta: stageText(h.delta24h, unit, t.locale, true) }) : undefined}
        />
        <Figure label={t("Water temp")} value={site.waterTemp ? fmt.temp(site.waterTemp.latest, true) : "—"} />
      </div>
      {q && q.series.length > 2 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="note mb-1">{t("Discharge, last 48 hours ({unit})", { unit: flowUnit })}</p>
          <TimeSeriesChart
            ariaLabel={t("Discharge at {site}, last 48 hours", { site: site.name })}
            times={q.series.map((p) => p.t)}
            height={130}
            timeZone={timeZone}
            series={[
              {
                key: "q",
                label: t("Discharge ({unit})", { unit: flowUnit }),
                color: "var(--color-series-1)",
                values: q.series.map((p) => riverFlow(p.v, unit).value),
                kind: "area",
                format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v < 10 && unit === "m" ? v.toFixed(1) : `${Math.round(v)}`),
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
