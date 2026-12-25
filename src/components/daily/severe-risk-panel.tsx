"use client";

import { NONE_MS, tellsNone } from "@/lib/none";
import { useMemo } from "react";
import { useOutlook } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useIn48 } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { usePlaceZone } from "@/hooks/use-place-zone";
import type { OutlookFeature, OutlookKind, OutlookResponse } from "@/lib/api/types";
import type { PlaceZone } from "@/lib/clock";
import { trueTime } from "@/lib/feeds/true-time";
import { OUTLOOK_RADIUS_KM, SPC_CATEGORICAL, SPC_PROB_STEPS, type SpcCategory, type SpcHazard } from "@/lib/feeds/parse";
import { geometryContains, type LatLon } from "@/lib/geo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { oneStop } from "@/lib/weather/say-time";
import { clockIn, fmtIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { HATCH_SWATCH } from "../radar/outlook-legend";
import { Skeleton } from "../ui/misc";
import { Chapter, Fact, HEAD_LINK } from "./chapter";

const HAZARDS: { kind: SpcHazard; label: string }[] = [
  { kind: "tornado", label: "Tornado" },
  { kind: "hail", label: "Hail" },
  { kind: "wind", label: "Wind" },
];
/** MRGL…HIGH: the five numbered levels of the meter. */
const LEVELS = (Object.keys(SPC_CATEGORICAL) as SpcCategory[]).slice(1);

interface HazardAt {
  pct: number;
  fill: string | null;
  /** The hatched significant-severe feature over the point, if any. */
  significant: OutlookFeature | null;
}

/** Highest probability (and any significant area) containing the point. */
function hazardAt(features: OutlookFeature[], p: LatLon): HazardAt {
  const out: HazardAt = { pct: 0, fill: null, significant: null };
  for (const f of features) {
    if (!geometryContains(f.geometry, p)) continue;
    if (f.properties.significant) {
      out.significant ??= f;
      continue;
    }
    const n = Math.round(Number(f.properties.label) * 100);
    const pct = Number.isFinite(n) && n > 0 ? n : f.properties.rank;
    if (pct > out.pct) {
      out.pct = pct;
      out.fill = f.properties.fill;
    }
  }
  return out;
}

/** Highest categorical risk containing the point. */
function categoryAt(features: OutlookFeature[], p: LatLon): OutlookFeature | null {
  let best: OutlookFeature | null = null;
  for (const f of features) if ((!best || f.properties.rank > best.properties.rank) && geometryContains(f.geometry, p)) best = f;
  return best;
}

/**
 * The categorical level a probability implies on its own (SPC's conversion,
 * roughly), so "Show on map" opens the hazard driving the risk.
 */
function impliedLevel(kind: SpcHazard, pct: number): number {
  const steps = kind === "tornado" ? [2, 5, 10, 30, 45] : [5, 15, 30, 60, Infinity];
  return steps.filter((s) => pct >= s).length;
}

/** "7:00 AM", or "Thu 7:00 AM" when the outlook ends on another day there (Day 1 runs to 12Z tomorrow). */
function untilLabel(expires: string, now: number, timeZone: PlaceZone, t: Translator): string {
  const clock = clockIn(timeZone, expires, t.locale);
  try {
    const date = fmtIn(timeZone, { year: "numeric", month: "numeric", day: "numeric" }, t.locale);
    if (date.format(new Date(expires)) === date.format(now)) return clock;
    return `${fmtIn(timeZone, { weekday: "short" }, t.locale).format(new Date(expires))} ${clock}`;
  } catch {
    return clock; // unknown zone name: clockIn has already fallen back to the device clock
  }
}

/** Today's SPC Day 1 outlook where the selected location is. "none": outside every risk area, "failed": SPC covers the place but can't be reached. */
export function useSevereRisk(enabled = true) {
  const loc = useAppStore((s) => s.location);
  const inside = useIn48(loc);
  const now = useNow(60_000);
  const categorical = useOutlook(enabled, "categorical");
  const tornado = useOutlook(enabled, "tornado");
  const hail = useOutlook(enabled, "hail");
  const wind = useOutlook(enabled, "wind");

  const cat = categorical.data;
  const torn = tornado.data;
  const hl = hail.data;
  const wnd = wind.data;
  const risk = useMemo(() => {
    const p = { lat: loc.lat, lon: loc.lon };
    const level = cat ? categoryAt(cat.features, p) : null;
    const hazards = {
      tornado: torn ? hazardAt(torn.features, p) : null,
      hail: hl ? hazardAt(hl.features, p) : null,
      wind: wnd ? hazardAt(wnd.features, p) : null,
    };
    // The response carries `expires` (see lib/feeds/outlook.ts) alongside the shared type.
    const expires = [cat, torn, hl, wnd]
      .map((d) => (d as (OutlookResponse & { expires?: string | null }) | undefined)?.expires)
      .find((e): e is string => typeof e === "string" && Number.isFinite(Date.parse(e)));
    return { level, hazards, expires: expires ?? null };
  }, [cat, torn, hl, wnd, loc.lat, loc.lon]);

  // An outlook past its time says nothing, and one of this morning can't say that there's no risk by now.
  const over = risk.expires != null && Date.parse(risk.expires) <= now;
  const old = over || !tellsNone(categorical, now, NONE_MS.outlook);
  // One that came in past its time already: SPC hasn't renewed its file, and asking again changes nothing.
  const overdue = over && (categorical.fetchStatus === "idle" || trueTime(categorical.dataUpdatedAt) >= Date.parse(risk.expires!));
  const unreachable = overdue || categorical.isError || categorical.failureCount > 1 || categorical.fetchStatus === "paused";
  const loading = [categorical, tornado, hail, wind].some((q) => q.data === undefined && !q.isError);
  const some = !!risk.level || HAZARDS.some(({ kind }) => (risk.hazards[kind]?.pct ?? 0) > 0 || risk.hazards[kind]?.significant);
  // Left out, the panel would say what it says on a quiet day.
  const state = unreachable && (!cat || over || (old && !some)) ? (inside === false ? "none" : "failed") : loading || over ? "loading" : some ? "shown" : "none";
  return { ...risk, byHazard: { tornado, hail, wind }, state } as const;
}

/**
 * The severe outlook at the selected location: categorical level, tornado /
 * hail / wind probabilities, and a shortcut to the overlay on the radar.
 * Renders nothing outside any thunderstorm area, and says so when SPC is unreachable.
 */
export function SevereRiskPanel({ className }: { className?: string }) {
  const t = useT();
  const timeZone = usePlaceZone();
  const fmt = useFormat();
  const setRadar = useAppStore((s) => s.setRadar);
  const setMode = useAppStore((s) => s.setMode);
  const now = useNow(60_000);
  const { level, hazards, expires, byHazard, state } = useSevereRisk();

  if (state === "none") return null;
  if (state === "failed")
    return (
      <Chapter name={t("Severe weather outlook")} className={className}>
        <p className="text-[0.90625rem] leading-[1.3125rem] text-ink-2">{t("No data. Severe storms are possible without this outlook saying so, so keep an eye on the warnings.")}</p>
      </Chapter>
    );
  if (state === "loading")
    return (
      <Chapter name={t("Severe weather outlook")} aria-busy="true" className={className}>
        <Skeleton className="h-7 w-52 max-w-full" />
        <Skeleton className="mt-3 h-2 w-full" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      </Chapter>
    );

  const code = level && level.properties.label in SPC_CATEGORICAL ? (level.properties.label as SpcCategory) : null;
  const levelNum = code ? SPC_CATEGORICAL[code].rank - 1 : 0; // TSTM is 0: below the numbered levels
  const headline = code ? t(SPC_CATEGORICAL[code].name) : level ? t("No data") : t("No severe risk");

  // The hazard implying the highest level opens on the map; ties go to tornado, then hail, then wind.
  let target: OutlookKind = "categorical";
  let best = 0;
  for (const { kind } of HAZARDS) {
    const h = hazards[kind];
    const score = h ? impliedLevel(kind, h.pct) * 2 + (h.significant ? 1 : 0) : 0;
    if (score > best) {
      best = score;
      target = kind;
    }
  }

  const until = expires ? untilLabel(expires, now, timeZone, t) : null;

  return (
    <Chapter
      name={t("Severe weather outlook")}
      className={className}
      action={
        <button
          type="button"
          className={HEAD_LINK}
          onClick={() => {
            setRadar({ showOutlook: true, outlookKind: target });
            setMode("severe");
          }}
        >
          {t("Show on map")}
        </button>
      }
    >
      <p className="text-[1.4375rem] leading-[1.8125rem] font-[650] tracking-[-0.018em] break-words text-ink max-[12rem]:text-[min(1.4375rem,11vw)]">
        {headline}
        {levelNum > 0 && (
          <span className="text-[0.9375rem] font-normal tracking-normal text-ink-2">
            <span className="sr-only">,</span> {t("level {n} of 5", { n: levelNum })}
          </span>
        )}
      </p>
      {/* Five steps, each in SPC's colour for that level; unreached steps stay neutral. */}
      <div role="meter" aria-label={t("SPC risk level")} aria-valuenow={levelNum} aria-valuemin={0} aria-valuemax={5} aria-valuetext={headline} className="mt-3 mb-4 grid grid-cols-5 gap-[3px]">
        {LEVELS.map((c, i) => (
          <span key={c} aria-hidden className={cn("h-2 rounded-[2px]", i >= levelNum && "bg-surface-3")} style={i < levelNum ? { background: SPC_CATEGORICAL[c].fill } : undefined} />
        ))}
      </div>

      <div className="mb-3 flex flex-wrap gap-3 *:min-w-min *:flex-1">
        {HAZARDS.map(({ kind, label }) => {
          const h = hazards[kind];
          const failed = !h && byHazard[kind].isError;
          const floor = SPC_PROB_STEPS[kind][0]!;
          return (
            <Fact
              key={kind}
              label={t(label)}
              value={
                failed || !h ? (
                  "—"
                ) : h.pct > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    {h.pct}%{h.fill && <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: h.fill }} />}
                  </span>
                ) : (
                  `<${floor}%`
                )
              }
              sub={
                failed ? (
                  t("Unavailable")
                ) : h?.significant ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink" title={t(h.significant.properties.name)}>
                    <span aria-hidden className="size-2.5 shrink-0 rounded-[1px]" style={HATCH_SWATCH} />
                    <span aria-hidden>{t("Significant")}</span>
                    <span className="sr-only">{t(h.significant.properties.name)}</span>
                  </span>
                ) : undefined
              }
            />
          );
        })}
      </div>
      <p className="note">
        {t("Chance of each hazard within {distance} of this location.", { distance: fmt.distanceKm(OUTLOOK_RADIUS_KM) })} {until ? oneStop(t("SPC Day 1, valid until {time}.", { time: until })) : t("SPC Day 1.")}
      </p>
    </Chapter>
  );
}
