"use client";

import { LayoutGrid } from "lucide-react";
import { useOpening } from "@/hooks/use-opening";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import type { DailyItem, DailyPanelId } from "@/lib/daily-layout";
import { PANEL_NAMES } from "@/lib/daily-panel-names";
import { dailySections } from "@/lib/daily-sections";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { todayIndex } from "@/lib/weather/day-view";
import { NearbyReports } from "../community/nearby-reports";
import { StormLead, StormTracking } from "../opening";
import { Skeleton } from "../ui/misc";
import { PanelBoundary } from "../ui/panel-boundary";
import { SECTION_TITLE } from "../ui/section-title";
import { ClimatePanel } from "./climate-panel";
import { ConditionsPanel } from "./conditions-panel";
import { FireSmokePanel } from "./fire-smoke-panel";
import { ForecastCredit } from "./forecast-credit";
import { ForecastSource } from "./forecast-source";
import { ForecasterNotesPanel } from "./forecaster-notes-panel";
import { NowBlock } from "./now";
import { RainSection } from "./rain-section";
import { RainfallPanel } from "./rainfall-panel";
import { SevereRiskPanel, useSevereRisk } from "./severe-risk-panel";
import { HeroLoading, HoursSection, leads, RadarStage, type StageWidth } from "./stage";
import { SunMoonPanel } from "./sun-moon-panel";
import { TenDays } from "./ten-days";

export interface PanelContext {
  /** Undefined while it loads, and when it can't be. */
  f: Forecast | undefined;
  /** The forecast can't be loaded and nothing is saved: panels that need it show nothing. */
  failed: boolean;
  air: AirQuality | undefined;
  now: number;
  /** "Storms heading your way" is on the page: our estimate may be shown. */
  estimate: boolean;
  spotters: boolean;
  /** On a phone's page as designed: the last panels are rows that open. */
  fold?: boolean;
  /** Add "Feels like" to the conditions: nothing above says it. */
  feels?: boolean;
  /** A warning leads the page: icons without the sun. */
  stern?: boolean;
  /** Nothing about how hard it rains or snows (stage.tsx, `wary`). */
  warned?: boolean;
  /** The same without `Doubt`. */
  wary?: boolean;
  /** Across the whole page. */
  strip?: boolean;
}

/** The storms on their way, where a person has moved them down the page. */
function StormsPanel() {
  const m = useOpening();
  // A storm that would lead the page says it here in full; the list has the others.
  const lead = m.opening.kind === "storm";
  if (!lead && !m.tracks.length) return null;
  return (
    <div className="page-section">
      <div className="on-frame overflow-hidden rounded-[var(--radius-panel)]">
        {lead && <StormLead model={m} />}
        <StormTracking model={m} className={cn(lead && "border-t border-line")} />
      </div>
    </div>
  );
}

/** The map with its bar in a panel of its own. */
function RadarPanel({ now, estimate, spotters }: PanelContext) {
  const m = useOpening({ estimate });
  return (
    <div className="page-section">
      <div className="relative h-[21rem] overflow-hidden rounded-[var(--radius-panel)] border border-line">
        <div className="absolute inset-0">
          <RadarStage model={m} now={now} timeZone={m.say.timeZone} storm={leads(m)} spotters={spotters} />
        </div>
      </div>
    </div>
  );
}

export function DaysPanel({ f, now, stern, warned, source, className }: { f: Forecast; now: number; stern?: boolean; warned?: boolean; /** The forecast's source under the days: a phone's quiet page has it here. */ source?: boolean; className?: string }) {
  const t = useT();
  // The National Weather Service, standing in for Open-Meteo, has seven or eight.
  const count = Math.min(10, f.daily.time.length - todayIndex(f, now));
  return (
    <section aria-label={count < 10 ? t("{n} days", { n: count }) : t("10-day forecast")} className={cn("page-section", className)}>
      <h2 className={cn(SECTION_TITLE, "mb-2")}>{count < 10 ? t("{n} days", { n: count }) : t("10 days")}</h2>
      <TenDays f={f} now={now} stern={stern} warned={warned} />
      {source && <ForecastSource f={f} now={now} className="mt-1.5" />}
    </section>
  );
}

const Room = ({ className }: { className: string }) => (
  <div className="page-section" aria-hidden>
    <Skeleton className={className} />
  </div>
);

/** What a panel shows while its forecast loads: itself when it doesn't need one, else the room it will take. */
const LOADING: Partial<Record<DailyPanelId, (c: PanelContext) => React.ReactNode>> = {
  hero: () => <HeroLoading />,
  hourly: () => <Room className="h-60" />,
  conditions: () => <Room className="h-24" />,
  outlook: () => <Room className="h-96" />,
  sunmoon: () => <Room className="h-48" />,
};
/** These have their own data. */
const OWN: ReadonlySet<DailyPanelId> = new Set(["storms", "radar", "severe", "notes", "reports"]);

/** Every Daily panel by id, standing on its own. Panels size to their column; several render nothing when they don't apply. */
const RENDER: Record<DailyPanelId, (c: PanelContext & { f: Forecast }) => React.ReactNode> = {
  storms: () => <StormsPanel />,
  hero: ({ f, now }) => <NowBlock f={f} now={now} className="page-section" />,
  nowcast: ({ f, now, wary }) => <RainSection f={f} now={now} warned={wary} className="page-section" />,
  hourly: ({ f, now, stern, warned }) => <HoursSection f={f} now={now} stern={stern} warned={warned} look="band" className="page-section" />,
  radar: (c) => <RadarPanel {...c} />,
  severe: () => <SevereRiskPanel />,
  conditions: ({ f, air, now, feels, strip }) => <ConditionsPanel f={f} air={air} now={now} feels={feels} strip={strip} />,
  outlook: ({ f, now, stern, warned }) => <DaysPanel f={f} now={now} stern={stern} warned={warned} />,
  sunmoon: ({ f, now, fold }) => <SunMoonPanel f={f} now={now} fold={fold} />,
  notes: ({ now, fold }) => <ForecasterNotesPanel now={now} fold={fold} />,
  climate: ({ f, now, fold }) => <ClimatePanel f={f} now={now} fold={fold} />,
  rainfall: ({ f, now, fold }) => <RainfallPanel f={f} now={now} fold={fold} />,
  fire: ({ f, air, now, fold }) => <FireSmokePanel f={f} air={air} now={now} fold={fold} />,
  reports: ({ now }) => <NearbyReports now={now} />,
};

/** One panel. A panel that fails hides itself and the rest keeps working; each tries again on a new place. */
export function DailyPanel({ id, c }: { id: DailyPanelId; c: PanelContext }) {
  return (
    <PanelBoundary name={PANEL_NAMES[id].label} resetKey={c.f ? `${c.f.lat},${c.f.lon}` : "loading"}>
      {c.f || OWN.has(id) ? RENDER[id](c as PanelContext & { f: Forecast }) : c.failed ? null : LOADING[id]?.(c)}
    </PanelBoundary>
  );
}

const Cell = ({ className, ...rest }: React.ComponentProps<"div">) => <div className={cn("min-w-0 empty:hidden", className)} {...rest} />;

/**
 * Panels beside each other with a rule above them all; under 1280 px as many
 * as fit, each with its own rule. One that has nothing to say leaves its
 * room to the others, and a row of such ones isn't there at all.
 */
function Row({ ids, narrow, c }: { ids: DailyPanelId[]; /** The first one is a small one. */ narrow?: DailyPanelId; c: PanelContext }) {
  if (!ids.length) return null;
  return (
    <div className="mx-6 flex flex-wrap gap-x-12 border-line not-has-[>:not(:empty)]:hidden xl:border-t vivid:gap-x-4 vivid:border-t-0">
      {ids.map((id) => (
        <Cell
          key={id}
          className={cn(
            "grow basis-80 border-t border-line xl:min-w-[17rem] xl:basis-0 xl:border-t-0 vivid:mb-4 vivid:border-t-0 vivid:*:h-full",
            // Alone in its row (the others don't apply here) it takes all of it.
            id === narrow && "xl:[&:has(~:not(:empty))]:grow-0 xl:[&:has(~:not(:empty))]:basis-[20.25rem]",
          )}
        >
          <DailyPanel id={id} c={c} />
        </Cell>
      ))}
    </div>
  );
}

/** What stands under the band, as designed: severe weather and people's reports first, then the conditions, then the day against the calendar. */
export function Chapters({ shown, width, quiet, outlook, source, c }: { shown: ReadonlySet<DailyPanelId>; width: StageWidth; quiet: boolean; /** The ten days are on the page (a phone has them among these). */ outlook: boolean; source: boolean; c: PanelContext }) {
  const t = useT();
  const pick = (...ids: DailyPanelId[]) => ids.filter((id) => shown.has(id));
  if (width !== "phone")
    return (
      <div className="vivid:pt-4">
        <Row ids={pick("severe", "reports", "notes")} narrow="severe" c={c} />
        <Row ids={pick("conditions")} c={{ ...c, strip: true }} />
        <Row ids={pick("sunmoon", "climate", "rainfall")} narrow="sunmoon" c={c} />
        <Row ids={pick("fire")} c={c} />
      </div>
    );

  const days = outlook && (c.f ? <DaysPanel key="outlook" f={c.f} now={c.now} stern={!quiet} warned={c.warned} source={source} /> : <DailyPanel key="outlook" id="outlook" c={c} />);
  const reports = shown.has("reports") && <DailyPanel key="reports" id="reports" c={c} />;
  // Under a warning people's reports come before next week.
  const open = [...(quiet ? [days, reports] : [reports, days]), ...pick("severe", "conditions").map((id) => <DailyPanel key={id} id={id} c={c} />)];
  const more = pick("notes", "sunmoon", "climate", "rainfall", "fire");
  const cell = "border-t border-line px-4 vivid:border-t-0 vivid:px-3 vivid:pt-3";
  return (
    <>
      {open.map((x, i) => (
        <Cell key={i} className={cell}>
          {x}
        </Cell>
      ))}
      {more.length > 0 && (
        // Without its heading when none of them has anything to say.
        <div className={cn(cell, "has-[>div>h2:last-child]:hidden")}>
          <div className="page-section pb-0! vivid:pb-2!">
            <h2 className={cn(SECTION_TITLE, "mb-2")}>{t("More detail")}</h2>
            {more.map((id) => (
              <DailyPanel key={id} id={id} c={{ ...c, fold: true }} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * The panels in the order and columns a person gave them, in the same open
 * style. A full-width panel with nothing to say today isn't there: left in,
 * it would end both columns above it at the longer one's foot.
 */
export function Arranged({ items, wide, c, wrap }: { items: DailyItem[]; /** Room for a left and a right column. */ wide: boolean; c: PanelContext; /** Puts something around a panel (the frame with its buttons). */ wrap?: (item: DailyItem, body: React.ReactNode) => React.ReactNode }) {
  const panel = (item: DailyItem) => {
    const body = <DailyPanel id={item.id} c={{ ...c, strip: item.col === "full" }} />;
    return wrap ? (
      wrap(item, body)
    ) : (
      <Cell key={item.id} className="border-t border-line max-md:-mx-4 max-md:px-4 vivid:mb-4 vivid:border-t-0">
        {body}
      </Cell>
    );
  };
  const gap = wrap ? "gap-4" : undefined;
  const has = (id: DailyPanelId) => items.some((x) => x.id === id);
  const { state } = useSevereRisk(has("severe"));
  const severe = state === "shown" || state === "failed";
  const m = useOpening({ estimate: has("storms") });
  const storms = m.opening.kind === "storm" || m.tracks.length > 0;
  const said = wrap ? items : items.filter((x) => (x.id === "severe" ? severe : x.id === "storms" ? storms : true));
  return (
    <div className={cn("flex flex-col px-4 md:px-6 vivid:pt-4", gap)}>
      {wide
        ? dailySections(said).map((s, i) =>
            s.kind === "full" ? (
              panel(s.item)
            ) : (
              <div key={`split-${i}`} className={cn("grid grid-cols-12 items-start", wrap ? "gap-4" : "gap-x-12 vivid:gap-x-4")}>
                <div className={cn("col-span-7 flex min-w-0 flex-col", gap)}>{s.main.map(panel)}</div>
                <div className={cn("col-span-5 flex min-w-0 flex-col", gap)}>{s.side.map(panel)}</div>
              </div>
            ),
          )
        : items.map(panel)}
    </div>
  );
}

/** The end of the page: the way into arranging it, and the forecast's source when nothing above has it. */
export function PageFoot({ onCustomize, f, now, source, narrow }: { onCustomize: () => void; f: Forecast | undefined; now: number; source: boolean; narrow: boolean }) {
  const t = useT();
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line vivid:border-t-0", narrow ? "p-4 pt-3.5" : "mx-6 pt-4 pb-6")}>
      <button
        type="button"
        // Where the keyboard returns to when the arranging is done (modes/daily-mode).
        id="customize-daily"
        onClick={onCustomize}
        className="inline-flex min-h-11 items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-4 text-[0.90625rem] leading-5 font-semibold text-ink transition-colors hover:bg-surface-2 max-md:w-full print:hidden"
      >
        <LayoutGrid className="size-[1.125rem]" aria-hidden />
        {t("Customize this page")}
      </button>
      {source && f && <ForecastSource f={f} now={now} className="vivid:rounded-[var(--radius-control)] vivid:bg-surface-1 vivid:px-3 vivid:py-1.5" />}
      {f && <ForecastCredit f={f} className="w-full vivid:rounded-[var(--radius-control)] vivid:bg-surface-1 vivid:px-3 vivid:py-1.5" />}
    </div>
  );
}
