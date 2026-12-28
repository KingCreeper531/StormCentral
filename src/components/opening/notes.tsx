"use client";

import { Clock, Globe, Info, RefreshCw, ShieldCheck, Siren, TriangleAlert } from "lucide-react";
import { useKeptPart } from "@/hooks/use-kept-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { WARNING_LINE } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { HAIL_IN, officialNow, weatherGov, whole, type StormWords } from "@/lib/opening";
import { actOfLead } from "@/lib/opening-tracks";
import { cn } from "@/lib/utils";
import { hourIn } from "@/lib/weather/say-time";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { StormMarkIcon } from "../map/layers/mark-icons";
import { ArrowWords, COVER, fitWords, PAD, PlainHeading, slabButton } from "./parts";
import { RotationKey, type Mapped } from "./rotation-key";
import { openWarningText } from "./sheet-store";

type Model = OpeningModel;

const TITLE = "leading-[1.12] font-bold tracking-[-0.03em] text-balance break-words";
const TITLE_REM = 2.0625;
const TEXT = "text-[0.90625rem] leading-[1.3125rem] text-pretty text-ink-2";

/** The first sentences of the note in bold: how old the last answer is. */
function CheckedDetail({ detail }: { detail: string }) {
  const t = useT();
  const at = detail.indexOf(t("There may be a warning we can't see. Use a weather radio, local TV or weather.gov."));
  return at > 0 ? (
    <>
      <b className="font-semibold text-ink">{detail.slice(0, at)}</b>
      {detail.slice(at)}
    </>
  ) : (
    detail
  );
}

const worldPlace = () => import("../world/world-place").then((m) => m.WorldPlace);
function WorldPlace(props: { className?: string; unanswered?: boolean; otherwise: React.ReactNode }) {
  const { Part } = useKeptPart(worldPlace, true, true);
  return Part ? <Part {...props} /> : props.otherwise;
}

/** Abroad that country's own warnings don't depend on whether the NWS answers: they stand in the place of its note. */
export function UnknownNote(props: Parameters<typeof NwsNote>[0]) {
  return <WorldPlace unanswered className={cn(PAD, props.className)} otherwise={<NwsNote {...props} />} />;
}

/** Warnings couldn't be loaded: never looks calm, says how old the last answer is, and where else to look. */
function NwsNote({ model: m, size = "full", className }: { model: Model; size?: "full" | "bar"; className?: string }) {
  const t = useT();
  const n = m.opening.notice;
  if (!n) return null;
  const bar = size === "bar";
  const again = (
    <button type="button" aria-disabled={m.retrying} onClick={() => !m.retrying && m.retry()} className={slabButton("solid", null, bar ? "basis-[max-content] text-sm" : "grow basis-[max-content]")}>
      <RefreshCw className={cn("mr-2 size-4", m.retrying ? "animate-spin" : "hidden")} aria-hidden />
      {t("Try again")}
    </button>
  );
  const link = (
    <a href={weatherGov(m.place)} target="_blank" rel="noopener noreferrer" className={slabButton("line", null, bar ? "basis-[max-content] text-sm" : "grow basis-[max-content]")}>
      {t("Open weather.gov")}
    </a>
  );
  if (bar)
    return (
      <section {...WARNING_LINE} aria-label={n.title} className={cn("on-frame flex flex-wrap items-center gap-x-6 gap-y-2.5 py-3", PAD, className)}>
        <div className="flex min-w-0 grow basis-64 items-start gap-3">
          <TriangleAlert className="size-6 shrink-0 text-est" aria-hidden />
          <div className="min-w-0">
            <PlainHeading className="text-base leading-6 font-[650] break-words">{n.title}</PlainHeading>
            <p className="mt-0.5 text-[0.84375rem] leading-[1.125rem] text-pretty text-ink-2">
              <CheckedDetail detail={n.detail} />
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1">
          {again}
          {link}
        </div>
      </section>
    );
  return (
    <section {...WARNING_LINE} aria-label={n.title} className={cn("pt-3 pb-4 md:pt-[18px]", PAD, className)}>
      <TriangleAlert className="size-[30px] text-est" aria-hidden />
      <div className="@container">
        <h1 className={cn(TITLE, "my-2")} style={{ fontSize: fitWords(n.title, TITLE_REM) }}>
          {n.title}
        </h1>
      </div>
      <p className={TEXT}>
        <CheckedDetail detail={n.detail} />
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {again}
        {link}
      </div>
    </section>
  );
}

/** "Rain and hail about 7:48 PM", with the time in the colour of estimates. */
function StormTitle({ storm: s, model: m }: { storm: StormWords; model: Model }) {
  const time = hourIn(m.say.timeZone, s.at, m.say.t);
  const at = s.from === "warning" ? -1 : s.title.lastIndexOf(time);
  if (at < 0) return s.title;
  return (
    <>
      {s.title.slice(0, at)}
      <span className="whitespace-nowrap text-est">{time}</span>
      {s.title.slice(at + time.length)}
    </>
  );
}

/** What else the radar sees in it, that the headline leaves out. */
function extras(s: StormWords, { t, units }: Model["say"]): string {
  if (!s.storm) return "";
  const hail = s.storm.maxHailIn ?? 0;
  return [s.storm.tvs && t("Radar-detected rotation."), s.storm.hailUnseen && t("Too far from the radar to tell hail."), hail >= HAIL_IN && t("Hail up to {size}.", { size: whole(formatters(units).precip(hail * 25.4)) })].filter(Boolean).join(" ");
}

/**
 * A storm on its way and no warning for the place: the estimate leads because
 * it's all there is, on the frame's colour, never red and never the calm sky.
 * Also a storm that has a warning elsewhere and is heading here.
 */
export function StormLead({
  model: m,
  size = "full",
  mapped = true,
  onPress,
  pressLabel,
  className,
}: {
  model: Model;
  size?: "full" | "bar";
  mapped?: Mapped;
  /** The bar as a button (it opens Radar on the other pages). */
  onPress?: () => void;
  pressLabel?: string;
  className?: string;
}) {
  const t = useT();
  const showRotation = useAppStore((x) => x.showRotation);
  const s = m.opening.storm;
  if (!s) return null;
  // The first sentence is the news; the rest says whose estimate it is.
  const cut = s.detail.search(/(?<=\.)\s/);
  const [first, rest] = cut > 0 ? [s.detail.slice(0, cut), s.detail.slice(cut + 1)] : [s.detail, ""];
  const warned = s.alert;
  // One the radar tracks: a press opens its details on Radar, from every page.
  const cell = s.storm;
  const own = cell && m.tracks.find((l) => l.storm.id === cell.id);
  const press = cell ? () => showRotation(cell.id, !!(own ?? s).storm!.tvs) : onPress;
  const title = press ? (
    <button type="button" onClick={press} className={cn("text-left", COVER)}>
      <StormTitle storm={s} model={m} />
      <span className="sr-only">. {cell ? t("Show this storm") : pressLabel}</span>
    </button>
  ) : (
    <StormTitle storm={s} model={m} />
  );
  // With more storms than this one the list comes next, and ends in the same line: once is enough.
  const listed = m.tracks.some((l) => l !== own);
  // It leads for its rain and hail, and turns too.
  const turns = own?.asRain ? own.plain : null;
  const act = actOfLead(m.opening, m.tracks, t);
  const official = officialNow(m.opening, m.place, m.say);
  const read = warned && (
    <button type="button" onClick={() => openWarningText(warned)} className={slabButton("line", null, size === "bar" ? "relative z-[1] text-sm" : "relative z-[1] mt-4")}>
      {t("Read the warning")}
    </button>
  );
  if (size === "bar")
    return (
      <section {...WARNING_LINE} aria-label={s.here ? s.title : t("Storm on its way")} className={cn("on-frame relative flex flex-wrap items-center gap-x-6 gap-y-2.5 py-2.5", PAD, className)}>
        <div className="flex min-w-0 grow basis-64 items-start gap-3">
          {warned ? <Siren className="mt-0.5 size-5 shrink-0 text-est" aria-hidden /> : <StormMarkIcon kind={own?.kind ?? ((cell?.level ?? 0) >= 3 ? "rotation" : (cell?.maxHailIn ?? 0) >= HAIL_IN ? "hail" : "rain")} size={24} className="shrink-0" />}
          <div className="min-w-0">
            <PlainHeading className="text-base leading-6 font-[650] break-words">
              {title}
            </PlainHeading>
            <p className="text-[0.84375rem] leading-[1.125rem] text-pretty text-ink-2">
              {s.detail} {turns?.risk} {act} {!official && s.note}
            </p>
            {official && (
              <p className="mt-0.5 text-[0.84375rem] leading-[1.125rem] text-pretty text-ink-2">
                <b className="font-semibold text-ink">{official.now}</b> {official.more}
              </p>
            )}
          </div>
        </div>
        {read}
      </section>
    );
  return (
    <section {...WARNING_LINE} aria-label={s.here ? s.title : t("Storm on its way")} className={cn("relative pt-3 pb-4 md:pt-1.5", PAD, className)}>
      <div className="@container">
        <h1 className={cn(TITLE, "mb-2 md:mt-2")} style={{ fontSize: fitWords(s.title, TITLE_REM, hourIn(m.say.timeZone, s.at, m.say.t)) }}>
          {title}
        </h1>
      </div>
      <p className={TEXT}>
        <b className="font-semibold text-ink">{first}</b> {rest} {turns?.risk} {act} {extras(s, m.say)}
      </p>
      {official && (
        <p className={cn(TEXT, "mt-2.5")}>
          <b className="font-semibold text-ink">{official.now}</b> {official.more} {official.detail}
        </p>
      )}
      {!listed && (mapped || !official) && (
        <p className="mt-3.5 flex items-center gap-[9px] text-[0.8125rem] leading-[1.0625rem] text-ink-2">
          {!mapped || warned || s.here ? <span>{s.note}</span> : official ? <ArrowWords>{t("The storm's path is dashed on the map.")}</ArrowWords> : <ArrowWords without={t("Follow official warnings.")}>{t("Dashed on the map. Follow official warnings.")}</ArrowWords>}
        </p>
      )}
      {!listed && <RotationKey marks={m.marks} mapped={mapped} className="mt-1.5 gap-[9px] text-[0.8125rem] leading-[1.0625rem] text-ink-2" />}
      {read}
    </section>
  );
}

/**
 * The line at the foot of the opening that answers "is there a warning?" when
 * none leads: no warnings (from a recent answer only), still checking, or a
 * place the National Weather Service doesn't cover. Nothing when a warning or
 * "we can't check warnings" already leads, or a watch is shown.
 */
export function CheckLine({ model: m, className }: { model: Pick<Model, "opening">; className?: string }) {
  const { noWarnings, notice, kind, official } = m.opening;
  // Said beside the storm that leads (officialNow).
  if (kind === "storm" && (noWarnings || official?.is === "ran")) return null;
  const line = noWarnings ?? (notice?.about === "unknown" ? null : notice);
  if (!line) return null;
  const Icon = noWarnings ? ShieldCheck : notice?.about === "beside" ? TriangleAlert : notice?.about === "uncovered" ? Globe : notice?.about === "partial" ? Info : Clock;
  const lines = (
    <div {...WARNING_LINE} className={cn("flex items-start gap-2.5 border-t border-line py-2.5 text-[0.90625rem] leading-[1.1875rem] md:pt-[13px] md:pb-3.5", className)}>
      <Icon className="mt-2 size-[1.3125rem] shrink-0" aria-hidden />
      <p className="min-w-0 break-words">
        <b className="block font-semibold">{line.title}</b>
        {(noWarnings || notice?.link?.label !== line.detail) && <span className="text-ink-2">{line.detail}</span>}
        {!noWarnings && notice?.link && (
          <a href={notice.link.href} target="_blank" rel="noopener noreferrer" className="block w-fit font-semibold underline underline-offset-2 pointer-coarse:py-2.5">
            {notice.link.label}
          </a>
        )}
      </p>
    </div>
  );
  // Abroad that country's own warnings take the line's place, as soon as they and their code are here.
  return !noWarnings && notice?.world ? <WorldPlace className={className} otherwise={lines} /> : lines;
}
