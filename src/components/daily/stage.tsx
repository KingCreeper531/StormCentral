"use client";

import { useContext, useEffect, useState } from "react";
import { useDrawn } from "@/hooks/use-drawn";
import { useMediaQuery, WIDE_PAGE } from "@/hooks/use-media-query";
import type { OpeningModel } from "@/hooks/use-opening";
import { useOverhead, useStormsSeen } from "@/hooks/use-overhead";
import { usePart } from "@/hooks/use-part";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import type { DailyPanelId } from "@/lib/daily-layout";
import { firstScreen, stagePlan, staysArranged, type StageBlock, type StageParts, type StagePlace } from "@/lib/daily-stage";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { dayAhead, slabLevel, warnsOfWet } from "@/lib/warning-advice";
import { hoursHeading } from "@/lib/weather/sentences";
import { withReading } from "@/lib/weather/day-view";
import { useAppStore } from "@/store/app-store";
import { HoursChart } from "../charts/hours-chart";
import { CheckLine, Opening, OpeningLead, StormTracking } from "../opening";
import { PAD } from "../opening/parts";
import { LiveHere } from "../shell/live-here";
import { NeedsPlacePart } from "../shell/needs-place-part";
import { PlaceHeader, useExampleTitle } from "../shell/place-header";
import { LoadFailed, type FailedQuery } from "../ui/load-failed";
import { Skeleton } from "../ui/misc";
import { PanelBoundary } from "../ui/panel-boundary";
import { PartFailed } from "../ui/part-failed";
import { SECTION_TITLE } from "../ui/section-title";
import { Doubt, LATER, UNANSWERED } from "./doubt";
import { ForecastSource } from "./source-part";
import { NowBlock, NowLine, QuietHero, QuietWords, RainLine, useSay } from "./now";
import { rainAhead, RainSection } from "./rain-section";

const loadRadar = () => import("./radar-stage").then((m) => m.default);

/** The map with its engine is the heaviest part of the page: it comes on its own, into the space kept for it. */
export function RadarStage(props: React.ComponentProps<Awaited<ReturnType<typeof loadRadar>>>) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(loadRadar, !useAppStore((s) => s.asksFirst));
  if (Part) return <Part {...props} />;
  if (failed) return <PartFailed text={t("The map couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} className="size-full bg-surface-2" />;
  return <div aria-hidden className="size-full bg-surface-2" />;
}

const loadOwnFirst = () => import("../alerts/own-warning").then((m) => m.OwnWarningFirst);
const loadFacts = () => import("./quiet-facts").then((m) => m.QuietFacts);

/** Wind, sun, rain and air in four lines: only from 768 px on, so no phone gets their code. Their place is kept until it's here. */
function Facts(props: Omit<React.ComponentProps<Awaited<ReturnType<typeof loadFacts>>>, "say">) {
  const say = useSay(props.now);
  const { Part, failed } = usePart(loadFacts);
  if (Part) return <Part {...props} say={say} />;
  return <div className={props.className} aria-hidden>{!failed && <Skeleton className="h-[11.75rem] w-full" />}</div>;
}

export type StageWidth = StageParts["width"];

/** From 768 px the opening is a column with something beside it; from 1280 px the whole band under it fits in a row. */
export function useStageWidth(): StageWidth {
  const wide = useMediaQuery("(min-width: 80rem)");
  const medium = useMediaQuery(WIDE_PAGE);
  return wide ? "wide" : medium ? "medium" : "phone";
}

/** What leads takes the whole opening: a warning, a storm, or "we can't check warnings". */
export const leads = (m: OpeningModel) => !!m.opening.warning || m.opening.kind === "unknown" || m.opening.kind === "storm";

const HOUR_MS = 3_600_000;
/** Special Weather Statements can be about a storm, ice or fog: what one is about, or null for an alert whose name says it. */
const statement = (a: WeatherAlert) => (/^special (weather|marine)/i.test(a.event) ? `${a.headline ?? ""} ${a.description}` : null);
/** An alert of a storm that may come, whether or not it leads. */
const ofStorm = (a: WeatherAlert) => a.lean || a.motion || statement(a) == null ? /tornado|thunderstorm|^special/i.test(a.event) : /thunderstorm|lightning|shower|hail|funnel/i.test(statement(a)!);
const endOf = (a: WeatherAlert) => Date.parse(a.ends ?? a.expires) || 0;

/**
 * What the page shows that the forecast may have missed, for `Doubt`: a warning that leads, a storm on its way or going
 * by, also when it doesn't lead, or an alert about one. The sky goes unsaid until the warning or a storm statement ends,
 * or an hour after the storm. Under a watch, which runs for hours, it can well be clear. Also while the warnings can't be had.
 */
export function doubt({ opening: { warning, storm, alerts, example }, tracks, unshown, unanswered, say }: OpeningModel, offset = 0): number | null {
  // At the example's place none leads, and they count all the same, as its storms do.
  const acts = warning ? [warning.alert] : example != null ? alerts.filter(slabLevel) : [];
  const stormy = alerts.filter(ofStorm);
  // A winter storm's or a tropical storm's leads no page, and runs for a day or more.
  const wet = (by: number) => alerts.some((a) => warnsOfWet(a, by));
  const until = Math.max(0, ...acts.map(endOf), ...stormy.map((a) => (statement(a) == null ? 0 : endOf(a))), ...[storm, ...tracks, ...unshown].map((s) => (s ? s.at + HOUR_MS : 0)));
  return acts.length || stormy.length || until ? until : unanswered || wet(dayAhead(say.now, offset)) ? UNANSWERED : wet(Infinity) ? LATER : null;
}

/**
 * `doubt`, also for an hour after a storm that was here has left the tracking, or shortly after Radar read rain over the
 * place, and while an airport nearby reports thunder: "Dry and sunny for the rest of the day" beside that reads wrong.
 * And as long as one's report of rain or snow counts that the forecast doesn't have, also under a warning for a later day.
 */
export function useDoubt(m: OpeningModel, f?: Forecast): number | null {
  const { now } = m.say;
  useStormsSeen(m);
  const here = useOverhead(m.place, now);
  const known = doubt(m, f?.utcOffsetSeconds);
  // Thunder at the airport says more than a warning of rain does.
  const asked = f?.current.thunder && (known ?? -1) < 0 ? 0 : known == null || known === LATER ? (f?.current.reported?.until ?? known) : known;
  // A strong storm near is reason enough, also when nobody saw it coming, and so is one lost from sight with its radar.
  const until = m.near || m.lost ? Math.max(asked ?? 0, now + HOUR_MS) : asked;
  return here ? Math.max(here, until ?? 0) : until;
}

const WET = /^\s*$|flood|storm|rain|snow|winter|blizzard|hurricane|tornado|tropical|typhoon|extreme wind|avalanche|\bic[ey]|freez|drizzle|sleet/i;
/** By its name, a statement by what it speaks of. One that says nothing counts. */
const isWet = (a: WeatherAlert) => ofStorm(a) || WET.test(statement(a) ?? a.event);
/** Whether nothing may be said of how hard it rains or snows: a warning leads, a storm is near, one of all the alerts the page shows is about it, or they aren't known in full. */
export const wary = (m: OpeningModel) => leads(m) || !m.known || m.overhead || m.near || m.lost || m.tracks.length + m.unshown.length > 0 || !!m.opening.storm || m.opening.alerts.some(isWet);

/** Asking for warnings usually takes a moment. This long the page waits to be told how to arrange itself, with only the temperature shown. */
const WAIT_MS = 2000;

/**
 * Whether the page can be arranged for this place, and whether it was for any: then its map is there already.
 * `leadFirst`: what leads isn't on the screen yet. The page's first arrangement waits for it; what's there later stays.
 */
function useSettled(checking: boolean, place: LatLon, leadFirst: boolean): { settled: boolean; before: boolean } {
  const [arranged, setArranged] = useState<LatLon | null>(null);
  const settled = (!checking && !(leadFirst && arranged == null)) || staysArranged(arranged, place);
  if (settled && arranged !== place) setArranged(place);
  useEffect(() => {
    if (settled) return;
    const id = setTimeout(() => setArranged(place), WAIT_MS);
    return () => clearTimeout(id);
  }, [settled, place]);
  return { settled, before: arranged != null };
}

/** The temperature's place while the forecast loads. */
export function HeroLoading() {
  return (
    <div className={cn("grow pt-2 pb-3.5 md:pt-[1.375rem] md:pb-[1.625rem]", PAD)} aria-hidden>
      <Skeleton className="mt-2.5 h-[5.25rem] w-44 md:mt-0 md:h-[7.75rem] md:w-56" />
      <Skeleton className="mt-6 h-5 w-40 md:mt-9" />
      <Skeleton className="mt-3 h-16 w-64 max-w-full" />
    </div>
  );
}

const NowLoading = ({ className }: { className: string }) => (
  <div className={className} aria-hidden>
    <Skeleton className="h-11 w-24 md:h-[4.125rem] md:w-32" />
    <Skeleton className="mt-4 hidden h-24 w-60 max-w-full md:block" />
  </div>
);

const HoursLoading = () => (
  <div aria-hidden className="h-full">
    <Skeleton className="h-6 w-60 max-w-full" />
    <Skeleton className="mt-5 h-[calc(100%-2.75rem)] min-h-[10.5rem] w-full" />
  </div>
);

export function HoursSection({ f: forecast, now, look, stern, warned, under, className, bleed }: { f: Forecast; now: number; look: "band" | "stage" | "flat"; stern?: boolean; /** See `wary`. */ warned?: boolean; under?: HTMLElement | null; className?: string; bleed?: boolean }) {
  const t = useT();
  const say = useSay(now);
  const f = withReading(forecast, now);
  return (
    <section aria-label={t("Next 24 hours")} className={cn("flex min-w-0 flex-col", className)}>
      <HoursChart
        f={f}
        now={now}
        look={look}
        stern={stern}
        warned={warned}
        under={under}
        bleed={bleed}
        className="min-h-0 grow"
        heading={<h2 className={cn(SECTION_TITLE, look === "stage" && "md:text-[1.3125rem] md:leading-[1.625rem] md:tracking-[-0.018em]")}>{hoursHeading(f, say) ?? t("Next 24 hours")}</h2>}
      />
    </section>
  );
}

export interface StageProps {
  model: OpeningModel;
  f: Forecast | undefined;
  air: AirQuality | undefined;
  airFailed: boolean;
  now: number;
  width: StageWidth;
  /** The panels that belong to it (lib/daily-layout). */
  top: ReadonlySet<DailyPanelId>;
  /** The forecast can't be loaded and nothing is saved. */
  failed: FailedQuery | null;
  /** Reports from the spotter network are on the page. */
  spotters: boolean;
  /** Conditions stand further down, with "Feels like". */
  details: boolean;
  /** Changes with the place: a part that failed tries again. */
  resetKey: string;
}

/** The opening and the band under it, as pictured: the map leads beside a warning, the hours on a quiet day. */
export function Stage({ model: m, f, air, airFailed, now, width, top, failed: query, spotters, details, resetKey }: StageProps) {
  const storm = leads(m);
  // A warning can be known before anything is drawn (hooks/queries: readWarningsFirst). It comes first then, on its own,
  // and doesn't wait for the hours, the rain and the map to be drawn with it.
  const drawn = useDrawn(storm);
  const unsure = useContext(Doubt) != null;
  const warned = unsure || wary(m);
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const { settled, before } = useSettled(m.opening.kind === "checking", m.place, storm && !drawn);
  const phone = width === "phone";
  const failed = query != null;
  const rain = f && top.has("nowcast") ? rainAhead(f, now, unsure) : { known: false, wet: false };
  const hero = top.has("hero");
  const map = top.has("radar");
  const plan = stagePlan({ width, storm, hero: hero && !failed, rain: rain.known, wet: rain.wet, hours: top.has("hourly") && !failed, map });
  const alone = !phone && plan.filter((p) => p.row === 1).length === 1;

  const example = useExampleTitle();
  const asked = useAppStore((s) => s.placeAsked);
  // Over our estimate of a storm, and on a phone under an official warning: its line further down is off the screen there.
  const estimated = m.opening.kind === "storm";
  const { Part: OwnFirst } = usePart(loadOwnFirst, estimated || (phone && storm));
  const ownFirst = OwnFirst && <OwnFirst under={!estimated} />;
  const quiet = f ? (
    hero ? (
      <QuietHero f={f} now={now} asking={m.asking} className={cn(alone && "max-w-[38rem]")} />
    ) : (
      <QuietWords f={f} now={now} asking={m.asking} />
    )
  ) : query ? (
    <div className={cn("grow py-4", PAD)}>
      {example && <h1 className="mb-2 text-[1.6875rem] leading-8 font-[650] tracking-[-0.025em] text-ink">{example}</h1>}
      {example && <NeedsPlacePart className="mb-3" />}
      {example && asked && <LiveHere className="-mt-3 mb-2 text-left" />}
      <LoadFailed query={query} what="the forecast" />
    </div>
  ) : hero ? (
    <HeroLoading />
  ) : null;

  const lead = phone ? (
    storm ? (
      <div className="on-frame">
        {estimated && ownFirst}
        <OpeningLead model={m} mapped={map} />
        {!estimated && ownFirst}
        {failed && quiet}
      </div>
    ) : (
      <Opening model={m} mapped={map}>
        {quiet}
      </Opening>
    )
  ) : (
    <div className={cn("flex h-full min-w-0 flex-col", m.tone === "sky" ? "on-sky" : "on-frame border-b border-line")}>
      <PlaceHeader tone={m.tone} className="bg-transparent!" />
      {estimated && ownFirst}
      <Opening model={m} mapped={map} forecastBelow className="grow bg-transparent!">
        {quiet}
      </Opening>
      {storm && failed && quiet}
    </div>
  );

  /** Side padding of a cell of the band: the page's margin at the edges, a gap between two. */
  const pad = (p: StagePlace) => (phone ? "px-4" : cn(p.col === 1 ? "pl-6" : "pl-0", p.last || p.col === 1 ? "pr-6" : "pr-10"));

  const body: Record<StageBlock, (p: StagePlace) => React.ReactNode> = {
    lead: () => lead,
    tracking: () => (
      <div className="on-frame border-b border-line">
        <StormTracking model={m} size="compact" mapped={map} />
        <CheckLine model={m} className="mx-4" />
      </div>
    ),
    now: (p) =>
      !f ? (
        <NowLoading className={cn("pt-[0.8125rem] md:pt-[1.375rem] md:pb-6", pad(p))} />
      ) : phone ? (
        <NowLine f={f} now={now} all={!details} className={cn("px-4 pt-[0.8125rem]", !top.has("hourly") && "pb-4")} />
      ) : (
        <NowBlock f={f} now={now} led className={cn("pt-[1.375rem] pb-3", pad(p))} />
      ),
    facts: (p) => (f ? <Facts f={f} air={air} airFailed={airFailed} now={now} className={cn("pt-3.5 pb-3", pad(p))} /> : <NowLoading className={cn("pt-[1.375rem] pb-6", pad(p))} />),
    rain: (p) =>
      !f ? null : phone && !storm && !rain.wet && hero ? (
        <RainLine f={f} now={now} className="border-t border-line px-4 py-1" />
      ) : (
        <div className={cn(phone ? "border-t border-line pt-[1.125rem] pb-2" : cn("pt-[1.1875rem] pb-2", !storm && p.col > 1 && "border-l border-line pl-6!"), pad(p))}>
          <RainSection f={f} now={now} warned={wary(m)} className={cn(p.last && p.col === 1 && !phone && "max-w-[44rem]")} />
          {phone && storm && <ForecastSource f={f} now={now} className="mt-1.5" />}
        </div>
      ),
    hours: (p) => {
      if (phone)
        return f ? (
          <HoursSection f={f} now={now} look={storm ? "flat" : "band"} stern={storm} warned={warned} under={under} bleed className={storm ? "pt-3 pb-4" : "pt-3.5 pb-3"} />
        ) : (
          <div className="px-4 pt-3 pb-4">
            <Skeleton className={storm ? "h-[5.8125rem]" : "h-[10.75rem]"} />
          </div>
        );
      // The big one beside the opening fills its row; in the band it has the height of the rain beside it.
      const big = p.row === 1;
      return (
        <div className={cn("pt-[1.1875rem]", big ? "h-full px-6 pb-7" : cn("pb-2", pad(p)))}>
          {f ? <HoursSection f={f} now={now} look={big ? "stage" : "band"} stern={storm} warned={warned} className={big ? "h-full" : undefined} /> : <HoursLoading />}
        </div>
      );
    },
    map: (p) => (
      <div className={cn("relative size-full overflow-hidden", phone ? (storm ? "min-h-[13.75rem]" : "h-[8.125rem]") : p.row === 1 ? "" : cn("min-h-[18.75rem]", p.row === 2 && "min-h-[16.5rem]", "border-t border-line"))}>
        <div className="absolute inset-0" inert={!settled}>
          <RadarStage model={m} now={now} timeZone={m.say.timeZone} storm={storm} chips={phone && !storm} spotters={spotters && !phone} />
        </div>
        {!settled && <Skeleton className="absolute inset-0 z-20 rounded-none bg-surface-2" />}
      </div>
    ),
  };

  const cell = (p: StagePlace, content: React.ReactNode, key: string) => (
    <div
      key={key}
      data-block={p.id}
      className={cn("min-w-0", p.id !== "lead" && "vivid:bg-surface-1", !phone && p.row === 3 && p.id !== "map" && "mx-6 border-t border-line *:px-0! vivid:mx-0 vivid:*:px-6!")}
      style={phone ? undefined : { gridRow: p.row, gridColumn: `${p.col} / ${p.last ? "-1" : "span 1"}` }}
    >
      {content}
    </div>
  );

  // Until it's known whether a warning leads, only the lead is there, and the room for the rest: what would have to
  // move a moment later isn't shown first. A map from the last place stays, under a cover: it moves to the new one
  // instead of being built again, its loop paused or not.
  const kept = (p: StagePlace) => settled || p.id === "lead" || (p.id === "map" && before);
  const cells = plan
    .filter((p) => kept(p) || p.row < 3 || phone)
    .map((p) =>
      kept(p)
        ? cell(p, p.id === "lead" ? lead : <PanelBoundary name={p.id} resetKey={resetKey}>{body[p.id](p)}</PanelBoundary>, p.id)
        : cell(
            p,
            <div className={cn("h-full", phone ? "p-4" : "min-h-[16.5rem] p-6")} aria-hidden>
              <Skeleton className={phone ? "h-28" : "size-full min-h-[13.5rem]"} />
            </div>,
            // Another one when a warning changes the arrangement: grey room doesn't slide over the page.
            `${p.id}-room${storm ? "-storm" : ""}`,
          ),
    );

  if (phone) {
    // Under a warning the first screen ends before the rain: the map takes the height that the words leave. The box
    // around it is there without one too, or the map would be built again when a warning comes or goes.
    const tall = settled && storm;
    const first = firstScreen(plan, tall);
    return (
      <div className="flex flex-col">
        {first > 0 && (
          <div
            className={cn("grid grid-cols-1", tall && "min-h-[calc(min(100svh,60rem)-var(--topbar-h)-var(--tabbar-h))] print:min-h-0")}
            style={tall ? { gridTemplateRows: plan.slice(0, first).map((p) => (p.id === "map" ? "minmax(min-content, 1fr)" : "auto")).join(" ") } : undefined}
          >
            {cells.slice(0, first)}
          </div>
        )}
        {/* What a tapped hour says under a warning: in the box above, the map would give way to it. Without one it's right under the hours. */}
        {tall && first > 0 && <div ref={setUnder} />}
        {cells.slice(first)}
      </div>
    );
  }
  return (
    <div
      aria-busy={!settled}
      className={cn("grid [--stage-h:clamp(540px,60svh,760px)] [@media(max-height:499px)]:[--stage-h:calc(100svh-3rem)]", width === "wide" ? "grid-cols-[min(38%,clamp(23.25rem,22vw,30rem))_min(28%,20.5rem)_minmax(0,1fr)]" : "grid-cols-[min(50%,21.25rem)_minmax(0,1fr)]")}
      style={{ gridTemplateRows: alone ? "auto" : "minmax(var(--stage-h), auto)" }}
    >
      {cells}
    </div>
  );
}
