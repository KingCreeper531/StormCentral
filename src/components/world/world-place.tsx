"use client";

import { ChevronRight, Globe, TriangleAlert } from "lucide-react";
import type { OpeningModel } from "@/hooks/use-opening";
import { Fragment, useCallback, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useHeight } from "@/hooks/use-height";
import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldPlace, useWorldWords } from "@/hooks/use-world-warnings";
import { nobodyWarns } from "@/lib/abroad-words";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import type { WeatherAlert } from "@/lib/api/types";
import type { Translator } from "@/lib/i18n/core";
import type { CountryTells } from "@/lib/world/tells";
import { agoInText } from "@/lib/time";
import type { WorldPlaceNow, WorldSourceNow } from "@/lib/world/answers";
import type { WorldWarning } from "@/lib/world/types";
import { nameInFull } from "@/lib/i18n/alert-name";
import { warningArrival } from "@/lib/opening";
import { MIN_PATH_KT } from "@/lib/storm-path-rules";
import { useT } from "@/lib/i18n/use-t";
import Link from "@/components/ui/link";
import { cn } from "@/lib/utils";
import { openWarnings } from "@/lib/open-warnings";
import { foremost } from "@/lib/world/order";
import { bestLang, headOf, issuedOf, leadsWith, levelOf, tellsText, titleOf, whenOf } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";
import { warningsBeside } from "../opening/near-warning";
import { COVER } from "../opening/parts";
import { PanelBoundary } from "../ui/panel-boundary";
import { NO_LEVEL } from "../map/layers/world-warnings-style";
import { OwnSentence, SourceCredit, WorldWarningItem } from "./warning-item";

/** What is known of a place that no warning holds, in a sentence; null where the list's own age says it (`tellsText`). */
function placeSays(data: WorldPlaceNow, t: Translator): { home: boolean; say: string | null } {
  const own = data.sources[0]!;
  // Basel, beside Germany, isn't Germany's: then the first word is that its own country's aren't here.
  const home = data.home === "ours";
  const mine = data.sources.filter((s) => home && (data.country ? s.countries.includes(data.country) : true));
  const without = t("We don't get this country's official warnings. There may be some.");
  /** The bold line where nothing holds the place: "none" only when each list that counts is new and whole. */
  const say =
    data.home === "without"
      ? without
      : !home
        ? t("We can't tell which country's warnings count here. There may be some we don't have.")
        : mine.some((s) => s.tells.is === "partial" && s.tells.unread)
          ? t("We may be missing a warning here: not all could be read.")
          : mine.length === 1 && own.tells.is === "partial" && own.tells.sea
            ? t(data.offLand ? "There are warnings for the sea from {issuer}. None for land here right now." : "No warning for land from {issuer} here right now. There are some for the sea.", { issuer: own.issuer })
            : mine.some((s) => s.tells.is === "partial")
              ? t("Some warnings of {issuer} can't be placed. There may be one here.", { issuer: mine.find((s) => s.tells.is === "partial")!.issuer })
              : mine.length && mine.every((s) => s.tells.is === "whole")
                ? mine.length === 1
                  ? t("No weather warning from {issuer} here right now", { issuer: own.issuer })
                  : t("No official weather warning here right now")
                : null;
  return { home, say };
}

/**
 * At a place abroad: that country's own warnings, or what can be said without any. `otherwise`: the line that stands there
 * for every country whose warnings we don't have, and while nothing is known.
 */
function WorldPlace({ className, unanswered, onlyOut = false, otherwise }: { className?: string; /** Before the NWS has answered: what is out, here or nearby, and not a word of there being none here. */ onlyOut?: boolean; /** The NWS hasn't said whether it warns here: then only where it surely doesn't. */ unanswered: boolean; otherwise: React.ReactNode }) {
  const t = useT();
  const now = useNow(60_000);
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, !unanswered || nobodyWarns(loc));
  // Our server no longer answers: what was out then isn't told as if it were now.
  if (!data?.sources.length || now - trueTime(dataUpdatedAt) > TOO_OLD_MS) return otherwise;
  const out = data.warnings.filter((w) => !w.ends || !isPast(Date.parse(w.ends), now));
  const here = out.filter((w) => !w.near && !w.somewhere);
  if (onlyOut && !out.length) return otherwise;
  const more = [
    { title: t("Official warnings nearby"), all: out.filter((w) => w.near) },
    { title: t("Somewhere in the country: read in the text where"), all: out.filter((w) => w.somewhere) },
  ].filter((m) => m.all.length > 0);
  const own = data.sources[0]!;
  const of = (id: string) => data.sources.find((s) => s.id === id)!;
  const Icon = here.length ? TriangleAlert : Globe;
  const { home, say } = placeSays(data, t);
  return (
    <section aria-label={t("Official warnings here")} className={cn("flex items-start gap-2.5 border-t border-line py-2.5 text-[0.90625rem] leading-[1.1875rem]", className)}>
      <Icon className="mt-0.5 size-[1.3125rem] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {/* With nothing here, what wasn't looked at belongs to the same words: "none" must not outweigh it. */}
        {(here.length > 0 || !onlyOut) && (
          <h2 className="font-semibold">
            {here.length ? t("Official warnings here") : (say ?? tellsText(own, now, t))}
            {!here.length && home && own.leavesOut && <span className="block">{t(own.leavesOut)}</span>}
          </h2>
        )}
        {here.length > 0 && data.home === "unsure" && <p>{t("We can't tell which country's warnings count here. There may be some we don't have.")}</p>}
        {/* Right under it: what that country's list never has. */}
        {here.length > 0 && home && own.leavesOut && <p className="text-ink-2">{t(own.leavesOut)}</p>}
        <div className="divide-y divide-line">
          {here.map((w) => (
            <WorldWarningItem key={w.id} warning={w} source={of(w.source)} now={now} />
          ))}
        </div>
        {more.map(({ title, all }) => (
          <Fragment key={title}>
            <h2 className="mt-2 font-semibold first:mt-0">{title}</h2>
            <div className="divide-y divide-line">
              {all.map((w) => (
                <WorldWarningItem key={w.id} warning={w} near source={of(w.source)} now={now} />
              ))}
            </div>
          </Fragment>
        ))}
        <div className="mt-1 space-y-1 text-[0.8125rem] leading-[1.125rem] text-ink-2">
          {data.sources.map((s) => (
            <div key={s.id}>
              <p>
                {(here.length > 0 || say != null || s !== own) && tellsText(s, now, t)} {s.undrawn.length > 0 && (
                  // Each of them, with its level and times, is told there.
                  <Link href={`/world-warnings#${s.id}`} className="underline underline-offset-2 hover:text-ink">
                    {t("Their places: {places}.", { places: s.undrawn.slice(0, 12).join(", ") })}
                  </Link>
                )} {s.leavesOut && !(home && s === own) && t(s.leavesOut)}
              </p>
              <SourceCredit source={s} />
            </div>
          ))}
          {data.without && home && <p>{t("Part of what's nearby is in a country whose warnings we don't have.")}</p>}
          <p>
            {t("These warnings can be some minutes late. In danger, follow the local authorities.")} {t("No notifications come for these warnings.")}
          </p>
        </div>
      </div>
    </section>
  );
}

/** What holds at the place now or soon, as long as our server still says so. */
function useHere(unanswered: boolean) {
  const now = useNow(60_000);
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, !unanswered || nobodyWarns(loc));
  const fresh = data && now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? data : undefined;
  return { now, here: (fresh?.warnings ?? []).filter((w) => !w.near && !w.somewhere && (!w.ends || !isPast(Date.parse(w.ends), now))), sources: fresh?.sources ?? [], data: fresh };
}

const withdrawnText = ({ issuer }: Pick<WorldSourceNow, "issuer">, t: Translator) => t("It may have been withdrawn. Until you know, act as if it's on. Check with {issuer}.", { issuer });

/** Under a graver one that is still to come: "Already in effect: Wind warning · Red level. Until 6 PM". Never that for one that may have been withdrawn. `now`: null for the name alone. */
const alreadyOn = (w: WorldWarning, source: Pick<WorldSourceNow, "issuer" | "zone">, now: number | null, t: Translator) =>
  [t(w.maybeWithdrawn ? "Maybe withdrawn: {warning}" : "Already in effect: {warning}", { warning: [titleOf(w, t), levelOf(w, source.issuer, t)].filter(Boolean).join(" · ") }), now != null && whenOf(w, source.zone, now, t)].filter(Boolean).join(". ");

/** The name a line has room for: "Wind warning · Red level", or the issuer's own where that is the title; and the doubt, if there is one. */
export function leadWords(w: WorldWarning, source: Pick<WorldSourceNow, "issuer" | "ownTitle">, t: Translator): string {
  const { name, own } = leadsWith(w, source, t);
  const warning = [own ? name : titleOf(w, t), levelOf(w, source.issuer, t)].filter(Boolean).join(" · ");
  return w.maybeWithdrawn ? t("Maybe withdrawn: {warning}", { warning }) : warning;
}

/** While our server has just started, its lists from before are minutes old, and the next ones seconds away: then nothing is said, or it would flash there at every update of ours. */
const JUST_NOW_MS = 30 * 60_000;
/** Whether what is told from it has to say how old it is. */
const isOld = (tells: CountryTells, now: number): tells is Extract<CountryTells, { is: "old" }> => tells.is === "old" && !(tells.looking && now - tells.asOf < JUST_NOW_MS);

/** As radar/radar-phone has it: the browser's text size against a phone's width. */
const LARGE_REM = 13.5;
/** Over the map of a phone's Radar, in letters so large that the whole block hid it. By 1rem as it's drawn: Android's text size and ours aren't heard by a media query. */
function useOverMap() {
  const [phone, setPhone] = useState(false);
  const [rem, height] = useHeight<HTMLSpanElement>();
  const measure = useCallback((el: HTMLSpanElement | null) => (setPhone(!!el?.closest("[data-slab]")), rem(el)), [rem]);
  return { measure, large: phone && height > 0 && height * LARGE_REM >= window.innerWidth };
}

/**
 * The same over a phone's map in very large letters: what it is, of which level and until when, and what holds already. The
 * issuer's headline and all else is one press away, in the panel, and heard here as ever.
 */
export function ShortLead({ lead, holds, source, from, title, lang, now, style, children }: { lead: WorldWarning; holds?: WorldWarning; source: WorldSourceNow; from?: WorldSourceNow; title: string | undefined; lang: string; now: number; style?: React.CSSProperties; children?: React.ReactNode }) {
  const t = useT();
  const named = leadWords(lead, source, t);
  return (
    <section aria-label={title} data-abroad-lead className="on-frame relative flex items-center gap-2 border-b border-line py-2 pr-2 pl-4" style={style}>
      {children}
      <div className="min-w-0 flex-1 text-[0.90625rem] font-semibold break-words">
        <h1 className="text-base leading-[1.25] font-bold">{named}</h1>
        <p className="leading-[1.25] tabular">{whenOf(lead, source.zone, now, t)}</p>
        {holds && from && (
          <p data-holds className="text-[0.8125rem] leading-[1.25]">
            {alreadyOn(holds, from, null, t)}
            <span className="sr-only">. {whenOf(holds, from.zone, now, t)}</span>
          </p>
        )}
        {[...new Set([source, from])].map((s) => s && isOld(s.tells, now) && <p key={s.id} data-old className="text-[0.8125rem] leading-[1.25] font-normal">{tellsText(s, now, t)}</p>)}
        <div className="sr-only">
          <p lang={lang}>{title}</p>
          {lead.maybeWithdrawn && <p>{withdrawnText(source, t)}</p>}
          {holds?.maybeWithdrawn && from && !(lead.maybeWithdrawn && from === source) && <p>{withdrawnText(from, t)}</p>}
          <p>{issuedOf(lead, source.issuer, source.zone, now, t)}</p>
        </div>
      </div>
      <button type="button" onClick={() => openWarnings(lead.id)} className={cn("grid min-h-11 shrink-0 place-items-center", COVER)}>
        <ChevronRight className="size-6" aria-hidden />
        <span className="sr-only">{t("The issuer's own text")}</span>
      </button>
    </section>
  );
}

/**
 * First on the page: a warning of a level that its country's entry says leads (the table in docs/WORLD-WARNINGS.md), in the
 * issuer's words. Never "take cover" by a judgment of ours.
 */
function WorldLead({ unanswered, bar }: { unanswered: boolean; bar: boolean }) {
  const t = useT();
  const { now, here, sources } = useHere(unanswered);
  const { measure, large } = useOverMap();
  // The gravest, as our server has them in order: also before a milder one that has begun, as everywhere in the app. It says when it begins.
  // One that holds already never vanishes behind it: it has a line, in the bar too.
  const { first: lead, holds } = foremost(here, now, true);
  const words = useWorldWords(lead?.id ?? null).data?.words;
  if (!lead) return null;
  const source = sources.find((s) => s.id === lead.source)!;
  const lang = bestLang(Object.keys(lead.names), t)!;
  const text = words?.find((w) => w.lang === lang);
  const from = sources.find((s) => s.id === holds?.source);
  const title = text?.headline ? headOf(text.headline) : lead.names[lang];
  const style = { borderLeft: `10px solid ${lead.level!.color}`, boxShadow: "inset 2px 0 0 rgb(255 255 255 / 0.8)" };
  const rem = (
    <span ref={measure} aria-hidden className="invisible absolute text-[1rem] leading-none">
      &nbsp;
    </span>
  );
  if (bar && large) return <ShortLead {...{ lead, holds, source, from, title, lang, now, style }}>{rem}</ShortLead>;
  return (
    <section aria-label={title} data-abroad-lead className={cn("on-frame border-b border-line px-4 md:px-6", bar ? "py-2" : "py-4")} style={style}>
      {bar && rem}
      <p className="text-[0.90625rem] font-semibold">{[titleOf(lead, t), levelOf(lead, source.issuer, t)].filter(Boolean).join(" · ")}</p>
      <h1 lang={lang} dir="auto" className={cn("font-bold break-words", bar ? "text-base leading-5" : "my-1 text-[1.625rem] leading-[1.15] tracking-[-0.02em]")}>
        {title}
      </h1>
      <p className="text-[0.90625rem] font-semibold tabular">{whenOf(lead, source.zone, now, t)}</p>
      {lead.maybeWithdrawn && <p>{withdrawnText(source, t)}</p>}
      {holds && from && (
        <p data-holds className={cn("flex items-baseline gap-2 text-[0.90625rem] font-semibold break-words tabular", !bar && "mt-1")}>
          <span aria-hidden className="size-3 shrink-0 rounded-[3px] border border-ink/60" style={{ background: holds.level?.color ?? NO_LEVEL }} />
          <span className="min-w-0">{alreadyOn(holds, from, now, t)}</span>
        </p>
      )}
      {holds?.maybeWithdrawn && from && !(lead.maybeWithdrawn && from === source) && <p>{withdrawnText(from, t)}</p>}
      {[...new Set([source, from])].map((s) => s && isOld(s.tells, now) && <p key={s.id} data-old className="text-[0.90625rem]">{tellsText(s, now, t)}</p>)}
      {!bar && text && (
        <div lang={lang} dir="auto" className="mt-1.5 space-y-1.5 text-[0.90625rem] leading-[1.3125rem] break-words whitespace-pre-line">
          <p>{text.description}</p>
          {text.instruction && <p>{text.instruction}</p>}
        </div>
      )}
      {!bar && text?.partial && <OwnSentence words={words!} />}
      <p className={cn("text-[0.8125rem] text-ink-2", !bar && "mt-1.5")}>{issuedOf(lead, source.issuer, source.zone, now, t)}</p>
    </section>
  );
}

type NwsNearby = { alert: WeatherAlert; distanceKm: number };
/** A tornado's or a flash flood's of the NWS's this near stays before all else, unless it says itself that it moves elsewhere. */
const COMES_KM = 8;
const comes = (a: WeatherAlert, km: number, { place, say }: OpeningModel) => km <= COMES_KM && /^(Tornado|Flash Flood) Warning$/.test(a.event) && (!a.motion || a.motion.speedKt < MIN_PATH_KT || warningArrival(a, place, say.now) != null);

/** The one line of the phone's closed sheet: that there is a warning, and which. `otherwise`: with none here, or none known. */
function WorldPeek({ model, large, also, onPress, otherwise }: { model: OpeningModel; /** The letters are so large that the panel's line has room for one name (radar/radar-phone). */ large?: boolean; /** The NWS's nearby, that would stand here without one of the country's own. */ also?: NwsNearby; onPress: () => void; otherwise: React.ReactNode }) {
  const t = useT();
  const unanswered = model.opening.kind === "unknown";
  const fmt = useFormat();
  const { now, here, sources, data } = useHere(unanswered);
  const { first, holds } = foremost(here, now);
  // The bar over the map has the first one already, with its times (`WorldLead`). Said twice, in large letters this one would
  // grow over that: here is only a name then, of the one that holds now where the bar's is still to come.
  const inBar = !!first?.leads && !model.opening.warning;
  const top = inBar && holds ? holds : first;
  // In large letters the first one's name alone and the count: with the second one it covered all of the map. Screen readers have the rest, and the open panel.
  const sub = cn("block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2", large && "sr-only");
  const second = inBar ? undefined : holds;
  // Neither the second one nor the bar's: both are named.
  const more = here.length - (holds ? 2 : 1);
  const unnamed = here.length - (inBar && holds ? 2 : 1);
  // With none here it says the same as the place's page, instead of sending people to a weather service whose list we have.
  if (!top && !also && data?.sources.length && data.home !== "without" && model.opening.kind === "uncovered") {
    const own = data.sources[0]!;
    const { home, say } = placeSays(data, t);
    return (
      <button type="button" onClick={onPress} className="min-h-14 min-w-0 flex-1 py-1.5 pl-4 text-left">
        <span className="block text-[0.9375rem] leading-[1.25rem] font-semibold break-words text-ink">{say ?? tellsText(own, now, t)}</span>
        {home && own.leavesOut && <span className="block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2">{t(own.leavesOut)}</span>}
      </button>
    );
  }
  if (!top || (also && comes(also.alert, also.distanceKm, model))) return otherwise;
  const source = sources.find((s) => s.id === top.source)!;
  const { lang, name, own } = leadsWith(top, source, t);
  const level = levelOf(top, source.issuer, t);
  const [before, after] = top.maybeWithdrawn ? t("Maybe withdrawn: {warning}", { warning: "\n" }).split("\n") : [];
  // At a border the second one can be another country's.
  const lists = [...new Set([source, sources.find((s) => s.id === second?.source) ?? source])];
  const ages = lists.flatMap(({ tells }) => (isOld(tells, now) ? [tells.asOf] : []));
  return (
    <button type="button" onClick={onPress} className="flex min-h-14 min-w-0 flex-1 flex-wrap items-center gap-x-2.5 pl-4 text-left">
      <span aria-hidden className="mt-4 size-3 shrink-0 self-start rounded-[3px] border border-ink/60" style={{ background: top.level?.color ?? NO_LEVEL }} />
      {/* With larger text the count goes under the names: beside them it would leave them a few letters a line. 22 px: the color's and the gap. */}
      <span className={cn("min-w-0 flex-1", large ? "basis-[calc(100%-22px)]" : "basis-[min(8rem,calc(100%-22px))]")}>
        <span className="block text-[0.9375rem] leading-[1.25rem] font-semibold break-words text-ink">
          {/* The open page has the whole sentence. The issuer's own name keeps its language, for a screen reader. */}
          {before}
          {own ? <span lang={lang}>{name}</span> : titleOf(top, t)}
          {level && ` · ${level}`}
          {after}
        </span>
        {!inBar && <span className={cn(sub, "tabular")}>{whenOf(top, source.zone, now, t)}</span>}
        {second && <span className={cn(sub, "tabular")}>{alreadyOn(second, sources.find((s) => s.id === second.source)!, now, t)}</span>}
        {!inBar && ages.length > 0 && (
          <span className={sub}>{t(lists.length > 1 ? "One of the lists is from {ago}." : "Its list is from {ago}.", { ago: agoInText(Math.min(...ages), now, t) })}</span>
        )}
        {also && <span className={sub}>{t("{distance} away, from the US weather service: {name}", { distance: fmt.distanceKm(also.distanceKm), name: nameInFull(also.alert, t) })}</span>}
      </span>
      {more > 0 && <span className={cn("ml-auto shrink-0 pr-1 text-xs text-ink-2 tabular", large && "sr-only")}>{t.plural(more, "and {n} more", "and {n} more")}</span>}
      {/* One that already holds isn't gone without a trace: the count of all that have no name in sight here. */}
      {large && unnamed > 0 && (
        <span aria-hidden className="ml-auto shrink-0 pr-1 text-xs text-ink-2 tabular">
          {t.plural(unnamed, "and {n} more", "and {n} more")}
        </span>
      )}
    </button>
  );
}

/** Whether the country's own stand above what the NWS has nearby: they hold the place, that one doesn't. */
function useBefore(model: OpeningModel): boolean {
  const { here } = useHere(model.opening.kind === "unknown");
  const beside = warningsBeside(model);
  return here.length > 0 && beside.length > 0 && !beside.some((n) => comes(n.alert, n.km, model));
}

/** The first on the page: one that leads, and the others too where the NWS has a warning nearby. In a bar over the map there's room for the leading one's name alone. */
function WorldFirst({ model, bar }: { model: OpeningModel; bar: boolean }) {
  const t = useT();
  const before = useBefore(model);
  const nws = model.opening.warning;
  if (!nws)
    return (
      <>
        <WorldLead bar={bar} unanswered={false} />
        {before && !bar && <WorldPlace className="px-4 md:px-6" unanswered={false} otherwise={null} />}
      </>
    );
  // The NWS's shape reaches over the border (Tijuana): whose it is, and the country's own under it.
  if ((nws.alert.source ?? "nws") !== "nws") return null;
  return (
    <>
      <p className="on-frame border-t border-line px-4 py-2 text-[0.84375rem] leading-[1.125rem] md:px-6">{t("This warning is from the US National Weather Service, for its side of the border. Its area reaches here.")}</p>
      {!bar && <WorldPlace className="px-4 md:px-6" unanswered={false} otherwise={null} />}
    </>
  );
}

/** The foot of the page, unless they stand above already; or in the place of "we can't check warnings", which is only about the NWS. */
function WorldFoot({ model, bar, className, otherwise }: { model: OpeningModel; bar: boolean; className?: string; otherwise: React.ReactNode }) {
  const before = useBefore(model);
  const unanswered = model.opening.kind === "unknown";
  if (before && !bar && !unanswered) return null;
  // Near the US, before the NWS has answered: what is out stands under "Checking warnings", and nothing else does.
  if (model.opening.notice?.about === "checking")
    return (
      <>
        {otherwise}
        <WorldPlace className={className} unanswered={false} onlyOut otherwise={null} />
      </>
    );
  return (
    <>
      {unanswered && <WorldLead bar={bar} unanswered />}
      <WorldPlace className={unanswered ? "px-4 md:px-6" : className} unanswered={unanswered} otherwise={otherwise} />
    </>
  );
}

/** Any of them, for pages that only have this name in their first code (opening/world-part). */
function Which({ is, model, bar = false, large, className, also, onPress, otherwise }: { is: "first" | "line" | "place"; model: OpeningModel; bar?: boolean; large?: boolean; className?: string; also?: NwsNearby; onPress?: () => void; otherwise?: React.ReactNode }) {
  if (is === "first") return <WorldFirst model={model} bar={bar} />;
  if (is === "line") return <WorldPeek model={model} large={large} also={also} onPress={onPress!} otherwise={otherwise} />;
  return <WorldFoot model={model} bar={bar} className={className} otherwise={otherwise} />;
}

/** Whatever goes wrong with these, the page stays, with what it says without them. */
export const WorldPart = (props: React.ComponentProps<typeof Which>) => (
  <PanelBoundary name="world-place" resetKey={`${props.model.place.lat},${props.model.place.lon}`} fallback={() => props.otherwise}>
    <Which {...props} />
  </PanelBoundary>
);
