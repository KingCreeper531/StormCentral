"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { compassPoint } from "@/lib/geo";
import { useFormat } from "@/hooks/use-format";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useT } from "@/lib/i18n/use-t";
import type { TrackLine } from "@/lib/opening-tracks";
import { actOfLead, MAX_TRACKS, mainTracks, saidByLead } from "@/lib/opening-tracks";
import { cn } from "@/lib/utils";
import { EstimateArrowIcon, StormMarkIcon } from "../map/layers/mark-icons";
import { Skeleton } from "../ui/misc";
import { useAppStore } from "@/store/app-store";
import { ArrowWords, COVER, PAD, PlainHeading } from "./parts";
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
  if (l.vague) return <span className={cn("block font-bold text-est", compact ? "text-[1.0625rem] leading-[1.5625rem]" : "w-[6.625rem] text-[1.125rem] leading-[1.375rem]")}>{l.time}</span>;
  return (
    <span className={cn("block", !compact && "min-w-[6.625rem]")}>
      <time
        dateTime={new Date(l.at).toISOString()}
        className={cn("font-bold whitespace-nowrap text-est tabular", compact ? "text-[1.25rem] leading-[1.5625rem] tracking-[-0.02em] @[21rem]:text-[1.375rem]" : "block text-[1.625rem] leading-[1.75rem] tracking-[-0.025em]")}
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

/** What a storm is, as the button that shows it on Radar: a press anywhere on its line counts. */
function Head({ line: l, className }: { line: TrackLine; className?: string }) {
  const t = useT();
  const show = useAppStore((s) => s.showRotation);
  return (
    <button type="button" data-back={`cell-${l.storm.id}`} onClick={() => show(l.storm.id, !!l.storm.tvs)} className={cn("text-left break-words", COVER, className)}>
      {l.plain.head}
      <span className="sr-only">. {t("Show it on the map")}</span>
    </button>
  );
}

/** One storm in the column: the time, the sign it has on the map, what it brings and where it is. */
function Row({ line: l, act }: { line: TrackLine; /** Whether it says what to do: not when the heading over it does. */ act: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const s = l.storm;
  return (
    <li className="relative flex flex-wrap items-start gap-x-3 border-t border-line py-[9px] first:border-t-0">
      <Eta line={l} compact={false} />
      <span className="block min-w-0 grow basis-32 pt-1">
        <span className="flex items-center gap-[7px] text-[0.9375rem] leading-[1.25rem] font-semibold">
          <StormMarkIcon kind={l.kind} size={20} className="shrink-0" />
          <Head line={l} className="min-w-0" />
        </span>
        <span className="mt-0.5 block text-[0.8125rem] leading-[1.0625rem] text-ink-2">
          {!l.asRain && l.plain.risk} {act && l.plain.act} {l.detail} {s.speedKt >= 3 && <span className="inline-block">{t("Moving {dir} at {speed}.", { dir: t(compassPoint(s.headingDeg)), speed: fmt.wind(s.speedKt / 1.943844) })}</span>}
        </span>
      </span>
    </li>
  );
}

/** One storm of the row under a phone's map: time and a few words. */
function Cell({ line: l }: { line: TrackLine }) {
  return (
    <li className="relative min-w-0 grow basis-[8.5rem] border-l border-line pl-[14px]">
      <Eta line={l} compact />
      <Head line={l} className="block text-sm leading-[1.125rem] font-semibold" />
      {/* The time stands above. Of a storm that turns, also how far off it passes, and what that means. */}
      <span className="block text-[0.8125rem] leading-[1.0625rem] break-words text-ink-2">{"closestKm" in l.storm ? l.plain.rest : !l.asRain && l.plain.risk}</span>
      <span className="sr-only">{l.detail}</span>
    </li>
  );
}

/** One storm in Radar's sheet: how many minutes, large, then what it means for the place. */
function Minutes({ line: l, brief }: { line: TrackLine; brief: boolean }) {
  const t = useT();
  const soon = l.minutes < 1;
  return (
    <li className="relative flex flex-wrap items-baseline gap-x-2 border-t border-line py-2 first:border-t-0 first:pt-0 min-[380px]:gap-x-3 max-[17rem]:block">
      {/* With very large text the words run on after the minutes: a column of their own would be a word wide. */}
      <span className={cn("min-w-[3.375rem] font-bold min-[380px]:min-w-[4.25rem] text-est tabular", l.vague ? "basis-full text-[1.0625rem] leading-[1.75rem]" : "whitespace-nowrap min-[380px]:text-right")}>
        {l.vague && l.time}
        <span aria-hidden hidden={l.vague}>
          <span className={cn("leading-[1.75rem] tracking-[-0.03em]", soon ? "text-[1.25rem]" : "text-[1.5rem] min-[380px]:text-[1.625rem]")}>{soon ? t("Now") : l.minutes}</span>
          {!soon && <span className="text-sm"> {t("min")}</span>}
        </span>
        {!l.vague && <span className="sr-only">{soon ? t("Now") : t.plural(l.minutes, "in {n} minute", "in {n} minutes")}</span>}
      </span>{" "}
      <span className="min-w-min grow basis-32">
        <Head line={l} className="block text-[0.9375rem] leading-[1.25rem] font-bold text-ink min-[380px]:text-base max-[17rem]:inline" />
        <span className={cn("block text-[0.84375rem] leading-[1.125rem] break-words text-ink-2", (brief || l.vague) && "sr-only")}>{l.vague ? l.detail : l.plain.rest}</span>
      </span>
    </li>
  );
}

/**
 * "Storm tracking": when the storms on radar get here, in yellow, always
 * called our estimate and always next to "Follow official warnings".
 *
 * - `size="column"`: Daily's and Radar's column.
 * - `size="compact"`: the two times side by side under a phone's map. No
 *   heading; the line below says whose estimate it is.
 * - `size="minutes"`: the same in Radar's sheet, the minutes first and large.
 *
 * Takes the colours of the surface it's on (on-frame, on-frame-2). Nothing
 * at all when there's no storm and no storm warning, or when the only storm
 * leads the page already.
 */
export function StormTracking({
  model: m,
  size = "column",
  mapped = true,
  glance = false,
  className,
}: {
  model: Pick<OpeningModel, "opening" | "tracks" | "marks" | "trackNote" | "soon" | "trackStatus">;
  size?: "column" | "compact" | "minutes";
  /** Whether a map on this page draws the dashed arrows; without one the list doesn't point to it. */
  mapped?: Mapped;
  /** Radar's sheet at rest: no more than leaves the warning in sight. */
  glance?: boolean;
  className?: string;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const listId = useId();
  const minutes = size === "minutes";
  const compact = size === "compact" || minutes;
  // With very large text, or on a phone on its side, all of it would cover the warning above: the open sheet has the rest.
  const large = useMediaQuery("(max-width: 17rem)");
  const low = useMediaQuery("(max-height: 499px)");
  const brief = glance && (large || low);
  const max = glance && large ? 1 : compact ? 2 : MAX_TRACKS;
  const shown = all ? m.tracks : mainTracks(m.tracks, max);
  const more = m.tracks.length - shown.length;
  const waiting = m.trackStatus === "loading" && !!m.opening.warning;
  // What leads isn't said again; that another storm is here by now is.
  const said = saidByLead(m.opening, m.tracks);
  if (!m.trackNote && (said || (!m.tracks.length && !waiting))) return null;
  const listed = m.tracks.length > 0 && !said;
  const arrow = listed && mapped;

  const list = listed ? (
    minutes ? (
      // Side by side where there's width for it: a phone on its side has no height to spare.
      <div className="@container">
        <ul id={listId} className="@min-[30rem]:flex @min-[30rem]:gap-x-6 @min-[30rem]:*:flex-1 @min-[30rem]:*:border-t-0 @min-[30rem]:*:pt-0">
          {shown.map((l) => (
            <Minutes key={rowKey(l)} line={l} brief={brief} />
          ))}
        </ul>
      </div>
    ) : compact ? (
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
          <Row key={rowKey(l)} line={l} act={!actOfLead(m.opening, m.tracks, t)} />
        ))}
      </ul>
    )
  ) : m.trackNote ? null : (
    // As tall as one storm, so nothing moves when the first time comes in.
    <div className={cn("space-y-1.5", compact ? "py-1" : "py-3")}>
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-3.5 w-44" />
    </div>
  );
  const say = (words: string | null, last: boolean) => words && <p className={cn("text-[0.9375rem] leading-[1.3125rem] font-semibold text-pretty", !compact && "mt-[9px]", last && listed && compact && "mb-1.5")}>{words}</p>;
  // Under a warning first of all that it can be here any minute, also in Radar's sheet with very large text: no time may stand alone there. Then what is, or was, overhead.
  const soon = !said && m.soon;
  const notes = (
    <>
      {say(soon || null, !m.trackNote)}
      {say(m.trackNote, true)}
    </>
  );
  const moreButton = !brief && (m.tracks.length > max || all) && (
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
        {notes}
        {list}
        {moreButton}
        <p className="mt-1.5 flex items-center gap-2 text-[0.84375rem] leading-[1.0625rem] font-semibold text-ink-2">
          {arrow && <EstimateArrowIcon size={30} className={cn("shrink-0 text-ink group-data-later/radar:invisible", minutes && "max-[379px]:hidden")} />}
          <span className={cn(minutes && "max-[379px]:text-[0.8125rem]")}>{listed ? t("Our estimate. Follow official warnings.") : t("Follow official warnings.")}</span>
        </p>
        {listed && <RotationKey marks={m.marks} mapped={mapped} className="mt-1.5 gap-2 text-[0.84375rem] leading-[1.0625rem] text-ink-2" />}
      </section>
    );
  return (
    <section aria-label={t("Storm tracking")} className={cn("flex flex-col pt-3 pb-2.5", PAD, className)}>
      <div className="flex flex-wrap justify-between gap-x-3 text-[0.8125rem] leading-[1.125rem] text-ink-2">
        <PlainHeading className="font-semibold text-ink">{t("Storm tracking")}</PlainHeading>
        {(listed || (waiting && !m.trackNote)) && <span>{t("Our estimate from radar")}</span>}
      </div>
      {notes}
      {list}
      {moreButton}
      <p className="mt-auto flex items-center gap-[9px] pt-1.5 text-[0.8125rem] leading-[1.0625rem] text-ink-2">
        {arrow ? <ArrowWords without={t("Follow official warnings.")}>{t("Dashed on the map. Follow official warnings.")}</ArrowWords> : <span>{t("Follow official warnings.")}</span>}
      </p>
      {listed && <RotationKey marks={m.marks} mapped={mapped} className="gap-[9px] pt-1.5 text-[0.8125rem] leading-[1.0625rem] text-ink-2" />}
    </section>
  );
}
