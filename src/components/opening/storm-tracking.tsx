"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { compassPoint } from "@/lib/geo";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import type { TrackLine } from "@/lib/opening-tracks";
import { MAX_TRACKS, mainTracks, saidByLead } from "@/lib/opening-tracks";
import { cn } from "@/lib/utils";
import { EstimateArrowIcon, StormMarkIcon } from "../map/layers/mark-icons";
import { Skeleton } from "../ui/misc";
import { PAD, PlainHeading } from "./parts";
import { RotationKey, type Mapped } from "./rotation-key";

/** "7:48 PM CDT" → the clock, and the zone beside it in small letters (only there when the place's clock isn't yours). */
function splitZone(time: string): [string, string | null] {
  const m = /^(.*(?:\d|[AP]M|m\.|noon|midnight))\s+(?![AP]M$)([A-Z][\w+\-:]*)$/.exec(time);
  return m ? [m[1]!, m[2]!] : [time, null];
}

/** An estimated time, in the colour only estimates have, and how long until then. */
function Eta({ line: l, compact }: { line: TrackLine; compact: boolean }) {
  const t = useT();
  const [clock, zone] = splitZone(l.time);
  const soon = l.minutes < 1;
  return (
    <span className={cn("block", !compact && "min-w-[6.625rem]")}>
      <time
        dateTime={new Date(l.at).toISOString()}
        className={cn("font-bold whitespace-nowrap text-est tabular", compact ? "text-[1.25rem] leading-[1.5625rem] tracking-[-0.02em] @[21rem]:text-[1.375rem]" : "block text-[1.625rem] leading-7 tracking-[-0.025em]")}
      >
        {clock}
        {zone && <small className="ml-1 text-[0.8125rem] font-medium tracking-normal">{zone}</small>}
      </time>{" "}
      <span className={cn("text-[0.8125rem] leading-[1.0625rem] font-medium whitespace-nowrap text-ink-2", compact ? "ml-0.5" : "block")}>
        <span aria-hidden>{soon ? t("now") : t("in {n} min", { n: l.minutes })}</span>
        <span className="sr-only">{soon ? t("now") : t.plural(l.minutes, "in {n} minute", "in {n} minutes")}</span>
      </span>
    </span>
  );
}

const rowKey = (l: TrackLine) => l.id;

/** One storm in the column: the time, the sign it has on the map, what it brings and where it is. */
function Row({ line: l }: { line: TrackLine }) {
  const t = useT();
  const fmt = useFormat();
  const s = l.storm;
  return (
    <li className="flex flex-wrap items-start gap-x-3 border-t border-line py-[9px] first:border-t-0">
      <Eta line={l} compact={false} />
      <span className="block min-w-0 grow basis-32 pt-1">
        <span className="flex items-center gap-[7px] text-[0.9375rem] leading-5 font-semibold">
          <StormMarkIcon kind={l.kind} size={20} className="shrink-0" />
          <span className="min-w-0 break-words">{l.title}</span>
        </span>
        <span className="mt-0.5 block text-[0.8125rem] leading-[1.0625rem] text-ink-2">
          {l.detail} {s.speedKt >= 3 && <span className="inline-block">{t("Moving {dir} at {speed}.", { dir: t(compassPoint(s.headingDeg)), speed: fmt.wind(s.speedKt / 1.943844) })}</span>}
        </span>
      </span>
    </li>
  );
}

/** One storm of the row under a phone's map: time and a few words. */
function Cell({ line: l }: { line: TrackLine }) {
  return (
    <li className="min-w-0 grow basis-[8.5rem] border-l border-line pl-[14px]">
      <Eta line={l} compact />
      <span className="block text-sm leading-[1.125rem] font-semibold break-words">{l.shortTitle}</span>
      <span className="sr-only">{l.detail}</span>
    </li>
  );
}

/**
 * "Storm tracking": when the storms on radar get here, in yellow, always
 * called our estimate and always next to "Follow official warnings".
 *
 * - `size="column"`: Daily's and Radar's column.
 * - `size="compact"`: the two times side by side under a phone's map, or in
 *   Radar's sheet. No heading; the line below says whose estimate it is.
 *
 * Takes the colours of the surface it's on (on-frame, on-frame-2). Nothing
 * at all when there's no storm and no storm warning, or when the only storm
 * leads the page already.
 */
export function StormTracking({
  model: m,
  size = "column",
  mapped = true,
  className,
}: {
  model: Pick<OpeningModel, "opening" | "tracks" | "marks" | "trackNote" | "trackStatus">;
  size?: "column" | "compact";
  /** Whether a map on this page draws the dashed arrows; without one the list doesn't point to it. */
  mapped?: Mapped;
  className?: string;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const listId = useId();
  const compact = size === "compact";
  const max = compact ? 2 : MAX_TRACKS;
  const shown = all ? m.tracks : mainTracks(m.tracks, max);
  const more = m.tracks.length - shown.length;
  const waiting = m.trackStatus === "loading" && !!m.opening.warning;
  if (saidByLead(m.opening, m.tracks) || (!m.tracks.length && !m.trackNote && !waiting)) return null;
  const arrow = m.tracks.length > 0 && mapped;

  const list = m.tracks.length ? (
    compact ? (
      // Each one has a line on its left; the first one's is outside the box.
      <div className="@container overflow-hidden">
        <ul id={listId} className="-ml-[15px] flex flex-wrap gap-y-2">
          {shown.map((l) => (
            <Cell key={rowKey(l)} line={l} />
          ))}
        </ul>
      </div>
    ) : (
      <ul id={listId}>
        {shown.map((l) => (
          <Row key={rowKey(l)} line={l} />
        ))}
      </ul>
    )
  ) : m.trackNote ? (
    <p className={cn("text-[0.9375rem] leading-[1.3125rem] font-medium text-pretty", !compact && "mt-[9px]")}>{m.trackNote}</p>
  ) : (
    // As tall as one storm, so nothing moves when the first time comes in.
    <div className={cn("space-y-1.5", compact ? "py-1" : "py-3")}>
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-3.5 w-44" />
    </div>
  );
  const moreButton = (m.tracks.length > max || all) && (
    <button
      type="button"
      aria-expanded={all}
      aria-controls={listId}
      onClick={() => setAll(!all)}
      className="-mx-1 inline-flex min-h-8 items-center gap-1 self-start rounded-[var(--radius-control)] px-1 text-[0.8125rem] font-medium text-ink-2 hover:text-ink pointer-coarse:min-h-11 print:hidden"
    >
      <ChevronDown className={cn("size-4 transition-transform", all && "rotate-180")} aria-hidden />
      {all ? t("Show fewer") : t("{n} more", { n: more })}
    </button>
  );

  if (compact)
    return (
      <section aria-label={t("Storm tracking, our estimate")} className={cn("px-4 py-[9px]", className)}>
        {list}
        {moreButton}
        <p className="mt-1.5 flex items-center gap-2 text-[0.84375rem] leading-[1.0625rem] font-semibold text-ink-2">
          {arrow && <EstimateArrowIcon size={30} className="shrink-0 text-ink" />}
          <span>{m.tracks.length ? t("Our estimate. Follow official warnings.") : t("Follow official warnings.")}</span>
        </p>
        <RotationKey marks={m.marks} mapped={mapped} className="mt-1.5 gap-2 text-[0.84375rem] leading-[1.0625rem] text-ink-2" />
      </section>
    );
  return (
    <section aria-label={t("Storm tracking")} className={cn("flex flex-col pt-3 pb-2.5", PAD, className)}>
      <div className="flex flex-wrap justify-between gap-x-3 text-[0.8125rem] leading-[1.125rem] text-ink-2">
        <PlainHeading className="font-semibold text-ink">{t("Storm tracking")}</PlainHeading>
        <span>{t("Our estimate from radar")}</span>
      </div>
      {list}
      {moreButton}
      <p className="mt-auto flex items-center gap-[9px] pt-1.5 text-[0.8125rem] leading-[1.0625rem] text-ink-2">
        {arrow && <EstimateArrowIcon className="shrink-0 text-ink" />}
        <span>{arrow ? t("Dashed on the map. Follow official warnings.") : t("Follow official warnings.")}</span>
      </p>
      <RotationKey marks={m.marks} mapped={mapped} className="gap-[9px] pt-1.5 text-[0.8125rem] leading-[1.0625rem] text-ink-2" />
    </section>
  );
}
