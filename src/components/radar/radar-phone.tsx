"use client";

import type { PlaceZone } from "@/lib/clock";
import { Layers } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useHeight } from "@/hooks/use-height";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { OpeningModel } from "@/hooks/use-opening";
import { startsAt, whenText } from "@/lib/alert-when";
import { whenLine } from "@/lib/alert-when-line";
import { lacksOutline } from "@/lib/alerts";
import { untilIn } from "@/lib/weather/view";
import { useRivers, withRiver } from "@/lib/flood-part";
import { CALM, FIXED_WARNING_LINE, WARNING_LINE } from "@/lib/first-visit";
import { nameInFull } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { maybeSoon } from "@/lib/only-rain";
import { moreWords } from "@/lib/opening";
import { saidByLead } from "@/lib/opening-tracks";
import { PATH_EVENTS } from "@/lib/storm-path-rules";
import { cn } from "@/lib/utils";
import { useWarningsAge } from "../opening/warnings-age";
import { CheckLine, StormTracking } from "../opening";
import { WorldPart } from "../opening/world-part";
import { useExampleTitle } from "../shell/place-header";
import { HANDLE, Sheet, TOUCH_HANDLE_EXTRA, type Detent } from "../ui/sheet";
import { HazardSwatch, type RankedAlert } from "./alert-list";
import { useLoop } from "./loop-context";
import { DetailBox, DetailHeader, PanelTabs, TabBody, type PanelActions } from "./radar-panel";
import { SelectionDetail, selectionLine, selectionTitle, type ActiveSelection, type Selection } from "./radar-selection";
import { frameTimeLabel } from "./radar-timeline";
import { BAR_UNIT, PlayButton } from "./time-bar";
import type { RadarData } from "./use-radar-data";
import type { PanelTab, PanelTabItem } from "./use-radar-tabs";
import { ReadingLine, useRadarSilent, useReadingText } from "./reading-line";

/**
 * The sheet lies over the time bar when it's open, so its header keeps play, pause and the frame's time. Beside the
 * tabs (`brief`) the time shows only while it says something: the newest scan, standing still, leaves its room to them.
 * It has one width for "8:12 PM" and "Forecast 11:30 PM" (on two lines), or the tabs would shift with every loop.
 * With large text the row is short of room for both, and the tabs have it.
 */
function HeaderTransport({ timeZone, brief = false }: { timeZone?: PlaceZone; brief?: boolean }) {
  const t = useT();
  const { loop } = useLoop();
  const still = !loop.playing && loop.index === loop.liveCount - 1;
  return (
    <div className={cn("ml-auto flex shrink-0 items-center gap-2 pr-1.5 [--spacing:4px]", BAR_UNIT)}>
      {!(brief && still) && <span className={cn("hidden w-[4.25rem] text-right text-xs text-balance text-ink-2 tabular", brief ? "@min-[22rem]:inline-block" : "min-[360px]:inline-block")}>{frameTimeLabel(loop, timeZone, t)}</span>}
      <PlayButton loop={loop} className="size-9 rounded-[var(--radius-control)] pointer-coarse:size-11" iconClass="size-[18px]" />
    </div>
  );
}

/** The browser's text size against a phone's width: twice the usual size on 430 px. */
const LARGE_REM = 13.5;
const LARGE_TEXT = `(max-width: ${LARGE_REM}rem), (max-height: ${LARGE_REM}rem)`;
/** The sheet's one line at rest: a row to press (min-h-14). */
const PEEK_LINE = 56;
/** The sheet at rest, handle and all, when its line would only repeat the slab over the map. */
const FOLDED = 44;
/** What the sheet takes at rest until it has measured itself. It must be right at the usual text size, or the sheet and the time bar above it jump. */
export const sheetAtRest = (coarse: boolean) => PEEK_LINE + HANDLE + (coarse ? TOUCH_HANDLE_EXTRA : 0);

export interface PhoneSheetProps {
  data: RadarData;
  opening: OpeningModel;
  mapped: boolean;
  items: PanelTabItem[];
  tab: PanelTab;
  onTab: (v: PanelTab) => void;
  selection: Selection | null;
  detail: ActiveSelection | null;
  /** The tabs are in front of a selection (someone pressed Layers with something selected). */
  tabsInFront: boolean;
  onBack: () => void;
  actions: PanelActions;
  detent: Detent;
  /** The time bar lies under the sheet at rest: its play button is here then. */
  barCovered: boolean;
  /** Half open it leaves so little map that the zoom buttons are away: its handle takes it down again, and says so. */
  zoomAway: boolean;
  onDetent: (d: Detent) => void;
  /** Opens the sheet on the tabs. */
  onOpen: (tab?: PanelTab) => void;
  onLayout: (heights: Record<Detent, number>) => void;
}

/**
 * Phones: at rest the sheet shows the next two storm times (or the selection, the nearest warning, or that there's
 * none) and the Layers button; open, it has the tabs or the detail of what's selected.
 */
export function PhoneSheet({ data: d, opening, mapped, items, tab, onTab, selection, detail, tabsInFront, onBack, actions, detent, barCovered, zoomAway, onDetent, onOpen, onLayout }: PhoneSheetProps) {
  const t = useT();
  const { loop } = useLoop();
  const coarse = useMediaQuery("(pointer: coarse)");
  const large = useMediaQuery(LARGE_TEXT);
  // Android's text size and our own (lib/text-size) make the letters larger without the query hearing of it. The sheet's
  // sentences then lay over "What to do", or all of the map: it goes by 1rem as it's drawn, but only where the strip over the
  // map says itself what holds here, or the open panel does (another country's).
  const [remRef, rem] = useHeight<HTMLSpanElement>();
  const brief = large || ((!!opening.opening.warning || d.alerts.ranked[0]?.inside || opening.opening.world) && !d.archived && rem > 0 && rem * LARGE_REM >= window.innerWidth);
  // The sheet at rest is as tall as its handle and what's under it, whatever the text size.
  const [peekRef, peekH] = useHeight<HTMLDivElement>();
  const [handle, setHandle] = useState(HANDLE + (coarse ? TOUCH_HANDLE_EXTRA : 0));
  const measure = useCallback(
    (el: HTMLDivElement | null) => {
      const above = el?.previousElementSibling;
      if (above instanceof HTMLElement) setHandle(above.offsetHeight);
      return peekRef(el);
    },
    [peekRef],
  );
  const showDetail = detail && !tabsInFront;
  const folded = !large && !barCovered && repeatsSlab(d, opening, detail);
  const near = d.alerts.ranked.filter((r) => !r.inside).length;
  // The line goes away when it folds, and with it the keyboard's place: that goes to the button beside it.
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) document.querySelector<HTMLElement>("[data-layers]")?.focus({ preventScroll: true });
  }, [folded]);
  const peek = (
    <div
      ref={measure}
      {...FIXED_WARNING_LINE}
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      // Folded, a press on the rest of the row stands in for the handle beside it.
      onClick={folded ? () => onOpen() : undefined}
      style={folded ? { marginTop: -handle } : undefined}
      className={cn("flex items-center gap-1 [--spacing:4px] pr-2", folded && "h-[44px]")}
    >
      <span ref={remRef} aria-hidden className="invisible absolute text-[1rem] leading-none">
        &nbsp;
      </span>
      {/* The slab over the map names what holds at the place. What's near it is said here. */}
      {folded ? (
        <span className="flex-1 pl-4 text-xs text-ink-2 tabular">{!!near && t.plural(near, "{n} more warning nearby", "{n} more warnings nearby")}</span>
      ) : (
        <Peek data={d} large={brief} opening={opening} mapped={mapped} detail={detail} actions={actions} onOpen={onOpen} />
      )}
      {/* Two of them are taller than the words with large text: they stand up beside the handle, which is in the middle. */}
      <div className={cn("flex shrink-0 flex-col items-center gap-1 min-[480px]:flex-row min-[480px]:gap-2", brief && barCovered && "-mt-6")}>
        {barCovered && <PlayButton loop={loop} className="size-11" iconClass="size-[21px]" />}
        <button
          data-layers
          type="button"
          aria-label={t("Radar & layers")}
          onClick={() => onOpen("radar")}
          className={cn("flex min-w-[60px] items-center justify-center rounded-[9px] text-[min(0.75rem,16px)] leading-[1.17] font-medium text-ink transition-colors hover:bg-surface-3", folded ? "h-[44px] gap-2 px-3" : "min-h-14 flex-col gap-1")}
        >
          <Layers className="size-[22px]" aria-hidden />
          {t("Layers")}
        </button>
      </div>
    </div>
  );
  const open = showDetail ? (
    <DetailHeader active={detail} onBack={onBack}>
      <HeaderTransport timeZone={d.timeZone} />
    </DetailHeader>
  ) : (
    <div className="@container flex items-center gap-1">
      <PanelTabs items={items} value={tab} onChange={onTab} className="flex-1" />
      <HeaderTransport timeZone={d.timeZone} brief />
    </div>
  );
  return (
    <Sheet
      detent={detent}
      onDetentChange={onDetent}
      ariaLabel={t("Warnings and radar layers")}
      peekHeight={(folded ? FOLDED : (peekH || PEEK_LINE) + handle) - (coarse ? TOUCH_HANDLE_EXTRA : 0)}
      header={detent === "peek" ? peek : open}
      onLayout={onLayout}
      // At rest the time bar ends close above: its slider keeps its whole height, and the word "Now" can be pressed.
      closes={zoomAway && t("Close panel, bring back zoom buttons")}
      handleReach={detent === "peek" && !barCovered ? 6 : undefined}
    >
      {showDetail && (
        <DetailBox active={detail} scrollBack>
          <SelectionDetail active={detail} data={d} opening={opening} onFocus={actions.focusPoint} />
        </DetailBox>
      )}
      {/* Kept while a detail is in front, so the way back leads to the same row. */}
      {/* An open list of warnings is one long warning line: the question where somebody lives lay on it, and none could be pressed. */}
      {/* A search gets the whole panel: the keyboard takes the lower half. */}
      <div hidden={!!showDetail} onFocus={(e) => "needsRoom" in e.target.dataset && onDetent("full")} {...(tab === "alerts" && detent !== "peek" && d.alerts.ranked.length > 0 && WARNING_LINE)}>
        {/* With storms on their way they lead the open sheet too: the times mustn't go away for the layers. */}
        {tab !== "radar" && (opening.tracks.length > 0 || opening.trackNote) && (
          <StormTracking model={opening} size="minutes" mapped={mapped && "keyed"} className="border-b border-line" />
        )}
        <CheckLine bar model={opening} className="border-t-0 border-b px-4" />
        <ReadingLine model={opening} className="border-b border-line px-4 py-2.5" />
        <TabBody tab={tab} data={d} selection={selection} actions={actions} />
      </div>
    </Sheet>
  );
}

/**
 * The one line at rest would say what the slab over the map says: then the map has the room. Not with the play button in
 * it, nor with large text, whose slab says less. Under a storm's warning not before its tracks have answered: they may
 * have a line of their own.
 */
const repeatsSlab = (d: RadarData, opening: OpeningModel, detail: ActiveSelection | null) => {
  const lead = opening.opening.warning?.alert.id;
  const event = opening.opening.warning?.alert.event ?? "";
  return !!lead && !(PATH_EVENTS.has(event) && opening.trackStatus === "loading") && !detail && !d.archived && !stormsLead(d, opening, detail) && d.alerts.ranked[0]?.alert.id === lead;
};

/** The sheet at rest gives the storms' times. Also when a storm warning leads and there's no time to give: the slab has said which warning, the sheet says that. */
const stormsLead = (d: RadarData, opening: OpeningModel, detail: ActiveSelection | null) =>
  !detail && !d.archived && (!!opening.trackNote || (opening.tracks.length > 0 && !saidByLead(opening.opening, opening.tracks)));

/**
 * The storm times in as few words as they go: when the next one is here, or closest where none comes. In the colour of
 * our estimates; that it's one, and what to follow instead, stands in the open sheet and is told to screen readers here.
 */
function firstStorm({ opening, tracks, soon, trackNote, trackNoteBrief }: OpeningModel, t: ReturnType<typeof useT>): { title: string; sub?: string; estimate?: boolean } {
  // The one that leads the page has its time up there.
  const lead = opening.kind === "storm" ? opening.storm?.storm?.id : undefined;
  const soonest = (from: "arriving" | "passing") => tracks.filter((l) => l.from === from && l.storm.id !== lead).sort((a, b) => a.at - b.at)[0];
  const l = soonest("arriving") ?? soonest("passing");
  if (!l) return { title: trackNoteBrief ?? soon ?? t("Storm tracking"), sub: trackNote ?? undefined };
  const n = l.minutes;
  const title = l.storm.echo ? `${l.title}: ${l.time}` : l.vague ? (maybeSoon(n) ? t("Storm within the hour, maybe soon") : t("Storm within the hour")) : l.from === "arriving" ? (n < 1 ? t("Storm here now") : t("Storm in {n} min", { n })) : n < 1 ? t("Storm close by now") : t("Storm close by in {n} min", { n });
  // The number stays with its unit.
  const time = title.replace(/ (?=min$)/, "\u00a0");
  const whose = t("Our estimate. Follow official warnings.");
  // Under a warning the time isn't what the one line says: somebody would wait for it.
  // One that is, or may be, overhead comes before any time.
  if (trackNote && trackNoteBrief) return { title: trackNoteBrief, sub: `${trackNote} ${time}. ${whose}` };
  return soon ? { title: soon, sub: `${time}. ${whose}` } : { title: time, sub: whose, estimate: true };
}

function Peek({ data: d, large, opening, mapped, detail, actions, onOpen }: { large: boolean } & Pick<PhoneSheetProps, "data" | "opening" | "mapped" | "detail" | "actions" | "onOpen">) {
  const t = useT();
  const fmt = useFormat();
  const { ranked, warningsFailed, warningsOld, national } = d.alerts;
  const example = useExampleTitle();
  const where = (r: RankedAlert) => {
    // The peek has one line: of one that hasn't begun, when it does.
    const begins = startsAt(r.alert, d.now);
    const when = begins != null ? t("from {start}", { start: untilIn(d.warningZone, begins, d.now, t) }) : (whenText(r.alert, d.warningZone, d.now, t) ?? "");
    // (No time where its end can't be read.)
    return (r.inside ? (lacksOutline(r.alert) && !example ? t("For your county, {when}", { when }) : example ? t("Over {place}, {when}", { place: d.placeName, when }) : t("Over your location, {when}", { when })) : t("{distance} away, {when}", { distance: fmt.distanceKm(r.distanceKm), when })).replace(/, $/, "");
  };
  // With no warnings about, what the radar shows says more than how far the list reaches; that's in the open sheet.
  const reading = useReadingText(opening);
  const silent = useRadarSilent();
  const aged = useWarningsAge(opening);
  useRivers(ranked.map((x) => x.alert));
  const top = ranked[0];
  // Of what holds at the place, the same number as in the strip over the map; else of what's around.
  const others = !top?.inside || d.archived ? [] : opening.opening.alerts.filter((a) => a.id !== top.alert.id);
  const here = !top?.inside ? 0 : d.archived ? ranked.filter((x) => x.inside).length : opening.opening.alerts.length;
  // Under a warning, or a storm that leads the page, more than one line would leave no map. The open sheet has the rest.
  const low = useMediaQuery("(max-height: 24rem)");
  const storms = stormsLead(d, opening, detail);
  const led = !!opening.opening.warning || opening.opening.kind === "storm";
  // Nor may the words about one lost from sight, or due, fill the screen.
  const named = storms && large && (led || !!opening.trackNote);
  const brief = large && (low || led || !!top || named);

  if (storms && !named) {
    return (
      // Close under the sheet's handle, which still takes a press that lands beside the words.
      <div className="pointer-events-none -mt-[13px] min-w-0 flex-1 [&_button]:pointer-events-auto">
        <StormTracking model={opening} size="minutes" glance mapped={mapped && "keyed"} />
        <ReadingLine model={opening} />
      </div>
    );
  }
  // Otherwise one useful line: the selection, else the most serious warning nearby, else what's known about warnings.
  const { notice } = opening.opening;
  const within = t("Within {distance} of {place}", { distance: fmt.distanceKm(d.radiusKm), place: d.placeName });
  const toWarnings = () => onOpen("alerts");
  let line: { color?: string; title: string; sub?: string; estimate?: boolean; checked?: string | false; calm?: true; press: () => void };
  if (named) line = { ...firstStorm(opening, t), press: toWarnings };
  else if (detail) {
    const r = detail.kind === "alert" ? ranked.find((x) => x.alert.id === detail.id) : undefined;
    const sub = detail.kind === "alert" ? (r ? where(r) : whenLine(detail.alert, d.warningZone, d.now, t)) : (selectionLine(detail, t) ?? "");
    line = { color: detail.kind === "alert" ? detail.alert.color : undefined, title: detail.kind === "alert" ? withRiver(nameInFull(detail.alert, t), detail.alert, t) : selectionTitle(detail, t), sub, press: () => onOpen() };
  } else if (top) line = { color: top.alert.color, title: withRiver(nameInFull(top.alert, t), top.alert, t), sub: where(top), press: () => actions.focusAlert(top.alert) };
  else if (example && !d.archived) line = { title: example, sub: reading ?? undefined, press: () => onOpen() };
  else if (d.archived && national.data && !warningsFailed) line = { title: t("No tornado, severe thunderstorm or flash flood warnings then"), sub: within, press: toWarnings };
  // Nobody we ask warns for this place: then there's no "no warnings" either.
  else if ((notice?.about === "uncovered" || notice?.about === "partial" || notice?.about === "beside" || (notice?.about === "ended" && opening.opening.kind !== "storm")) && !(warningsFailed && notice.about === "partial")) line = { title: notice.title, sub: notice.detail, press: toWarnings };
  else if (warningsFailed || notice?.about === "unknown" || notice?.about === "ended") line = { title: t("Warnings unavailable"), sub: t("NWS alerts could not be loaded"), press: toWarnings };
  else if (!national.data || warningsOld || notice) line = { title: t("Loading warnings"), sub: t("NWS active alerts"), press: toWarnings };
  else if (d.alerts.lacking) line = { title: t("The map may be missing some warnings."), press: toWarnings };
  // Nor from an archive that stands in for the NWS's list.
  else if (!d.archived && national.data?.from) line = { title: t("Warnings unavailable"), sub: t("NWS alerts could not be loaded"), press: toWarnings };
  // Beside the storm that leads stands whether a warning is out here: "none nearby" under it would play that down.
  else if (opening.opening.kind === "storm") line = { title: t("Warnings and radar layers"), sub: within, press: () => onOpen() };
  else line = { title: t(d.alerts.allAsked ? "No tornado or thunderstorm warnings nearby" : "No US tornado or thunderstorm warnings nearby"), sub: reading ?? within, checked: d.alerts.checked, calm: true, press: () => onOpen() };
  const abroad = !detail && !top?.inside && !d.archived && (opening.opening.world || notice?.about === "unknown");
  // Abroad, whoever has the sheet closed sees that there's a warning too.
  const said = (
      <button type="button" onClick={line.press} {...(line.calm && CALM)} className="flex min-h-14 min-w-0 flex-1 flex-wrap items-center gap-x-2.5 py-1.5 pl-4 text-left">
        {line.color && <HazardSwatch color={line.color} className="mt-4 self-start" />}
        {/* With large text the count goes under these lines, so their words stay whole. */}
        <span className="min-w-0 flex-1 basis-[6.5rem]">
          <span className={cn("block text-[0.9375rem] leading-[1.25rem] font-semibold break-words", line.estimate ? "text-est tabular" : "text-ink")}>{line.title}</span>
          {/* Also with large text: "none" doesn't stand without its age. Only, where the strip over the map says it there's no room to say it twice. */}
          {line.checked && !(large && aged) && <span className="block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2 tabular">{line.checked}</span>}
          {/* The others stay in sight as a number. (Screen readers have it below, with a name.) */}
          {brief && !detail && !named && here > 1 && <span aria-hidden className="block text-[0.8125rem] leading-[1.125rem] text-ink-2">{t.plural(here - 1, "and {n} more", "and {n} more")}</span>}
          {line.sub && <span className={cn("block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2 tabular", brief && "sr-only")}>{line.sub}</span>}
          {/* A dry map means nothing then, whatever else has the line. */}
          {silent && reading && line.sub !== reading && <span className={cn("mt-0.5 block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2", brief && "sr-only")}>{reading}</span>}
        </span>
        {!detail && !named && ranked.length > 1 && <span className={cn("max-w-[6.5rem] shrink-0 text-right text-xs text-ink-2 tabular", brief && "sr-only")}>{here > 1 ? moreWords(others, t) ?? t.plural(here - 1, "and {n} more", "and {n} more") : t("{n} more nearby", { n: ranked.length - 1 })}</span>}
      </button>
  );
  return (
    <>
      {abroad ? <WorldPart is="line" large={large} model={opening} also={top} onPress={toWarnings} otherwise={said} /> : said}
      {!reading && <ReadingLine model={opening} />}
    </>
  );
}
