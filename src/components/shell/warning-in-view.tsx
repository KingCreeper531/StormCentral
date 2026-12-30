"use client";

import { ChevronRight, Siren } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHeight } from "@/hooks/use-height";
import { useKeptPart } from "@/hooks/use-kept-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { isOver as hasRun } from "@/lib/alerting/told";
import type { WeatherAlert } from "@/lib/api/types";
import { WARNING_LINE } from "@/lib/first-visit";
import { distanceToGeometryKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { BESIDE_KM } from "@/lib/none-out";
import { isOver, isTest, placeInSentence, untilText, warningName } from "@/lib/opening";
import { slabLevel, warningKind, type SlabLevel } from "@/lib/warning-advice";
import { openWarnings } from "@/lib/open-warnings";
import { cn } from "@/lib/utils";
import { openWarningText, openWhatToDo, useWarningSheet } from "../opening/sheet-store";
import { loadAbroad, useAbroadLeads } from "./abroad-ahead";
import { useAbroadBar } from "./abroad-bar";
import { swipeOn } from "./bar-swipe";
import { namedByPanel, useBriefBar } from "./brief-bar";
import { useModeNav } from "./use-mode-nav";

/** What the slim bar says of a warning: here and as the red bar of the pages about something else (./red-bar). */
export interface BarWords {
  id: string;
  /** Null: right beside the place, which asks nobody to take cover. */
  level: SlabLevel | null;
  title: string;
  words: string;
  /** The same in its two parts, where it has a name to leave out while Radar's panel shows it (./brief-bar). `panel`: what the panel says for it, where that isn't the name itself. */
  parts?: { name: string; until: string; panel?: string };
  /** Of one from abroad: its level's color, and the language of its name where that is the issuer's own. */
  stripe?: string;
  lang?: string;
}

/** The color of a level from abroad stands beside the words: in it, they'd pass for a warning of ours. */
export const stripeOf = ({ stripe }: BarWords): React.CSSProperties | undefined => (stripe ? { borderLeft: `10px solid ${stripe}`, boxShadow: "inset 2px 0 0 rgb(255 255 255 / 0.8)" } : undefined);

export const barSurface = (level: SlabLevel | null) => (level === "red" ? "on-warn" : level ? "on-urgent" : "on-frame border-b border-line");

export function BarButton({ bar, onPress, leads, brief = false, className }: { bar: BarWords; onPress: () => void; /** The name is only for screen readers; "names": where it has two, the times are. */ brief?: ReturnType<typeof useBriefBar>; /** Where a press leads, for screen readers. */ leads: string; className?: string }) {
  return (
    <button type="button" onClick={onPress} className={cn("flex min-h-11 w-full items-center gap-2 py-1.5 text-left [--focus-offset:-3px]", className)}>
      <Siren className="size-[1.1875rem] shrink-0 max-[17rem]:hidden" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 leading-[1.25]">
        <span lang={bar.lang} className={cn("text-[length:var(--bar-title,1rem)] font-bold tracking-[-0.01em]", brief === true && bar.parts?.name === bar.title && "sr-only")}>
          {bar.title}
        </span>
        <span className="text-[length:var(--bar-words,0.875rem)] font-medium">
          {brief === "names" && bar.parts?.panel ? (
            <>
              {bar.parts.name} <span className="sr-only">{bar.parts.until}</span>
            </>
          ) : brief === true && bar.parts && bar.parts.name !== bar.title ? (
            <>
              <span className="sr-only">{bar.parts.name} </span>
              <span className="inline-block first-letter:uppercase">{bar.parts.until}</span>
            </>
          ) : (
            bar.words
          )}
        </span>
      </span>
      <span className="sr-only">. {leads}</span>
      <ChevronRight className="size-[1.125rem] shrink-0 max-[17rem]:hidden" aria-hidden />
    </button>
  );
}

/** A tornado warning in effect whose edge is right beside the place: the town may well be partly in it. */
export function tornadoBeside({ around, opening: o, place, say }: Pick<OpeningModel, "around" | "opening" | "place" | "say">): WeatherAlert | null {
  if (o.example) return null;
  const left = new Set(around.flatMap((a) => a.references ?? []));
  return (
    around.find((a) => {
      if (!a.geometry || warningKind(a) !== "tornado" || !slabLevel(a) || left.has(a.id) || isOver(a) || hasRun(a, say.now) || isTest(a) || o.alerts.some((x) => x.id === a.id)) return false;
      const km = distanceToGeometryKm(a.geometry, place);
      return km != null && km <= BESIDE_KM;
    }) ?? null
  );
}

/** What the bar tells of: the warning that leads, or a tornado's right beside the place. */
export function barOf(m: OpeningModel): (BarWords & { alert: WeatherAlert; name: string }) | null {
  const w = m.opening.warning;
  const { t } = m.say;
  if (w) return { id: w.alert.id, alert: w.alert, level: w.level, name: w.name, title: w.action, words: [w.name, w.until].filter(Boolean).join(" "), ...(w.until && { parts: { name: w.name, until: w.until } }) };
  const near = tornadoBeside(m);
  if (!near) return null;
  const name = warningName(near, t);
  const place = placeInSentence(m.place.name);
  return { id: near.id, alert: near, level: null, name, title: place ? t("{event} right beside {place}", { event: name, place }) : t("{event} right beside your area", { event: name }), words: untilText(near, m.say) ?? "" };
}

/** This much of a block without a heading has to be in sight for it to count as seen, px. */
const ENOUGH = 48;
const DIALOG = "dialog[open],[aria-modal=true]:not([data-leaving] *)";
const OWN = "[data-warning-bar]";
/** Whether one from abroad can lead here: never beside one of the NWS's or Canada's. */
export const mayBeAbroad = (m: OpeningModel) => !barOf(m) && !m.opening.warning && !m.opening.example && (m.opening.world || m.opening.kind === "unknown");

/** The dialog in front, or null. */
const front = () => [...document.querySelectorAll<HTMLElement>(DIALOG)].at(-1) ?? null;

/**
 * Whether somebody sees the warning's own block now: what to do, its largest words. Not scrolled away but for its
 * buttons, which don't say of what warning they are, and under no sheet or dialog. This bar itself doesn't count as in
 * its way, but while it's there (`barred`) all of the words have to show, or it would come and go forever: a sheet makes
 * way for it, and lets a bit of the block be seen. So the sheet counts from where it lies without the bar; and where a
 * good part of "What to do" is under it there, the bar is there to be pressed instead.
 */
export function blockSeen(blocks: Iterable<Element>, barred = false): boolean {
  const { innerHeight: h, innerWidth: w } = window;
  const sheet = document.querySelector<HTMLElement>("[data-sheet]");
  // Also for the sheet's own lines, which never count: with two tornado warnings its line can name the far one, and its open list scrolls past the near one.
  const edge = sheet ? sheet.getBoundingClientRect().top + sheet.offsetHeight - +sheet.dataset.sheet! : h;
  /** How much of it is in sight, px, and whether its beginning is. */
  const inSight = (block: Element, r: DOMRect) => {
    const x = Math.min(w - 1, Math.max(0, r.left + Math.min(r.width / 2, 40)));
    let [seen, first] = [0, false];
    for (let y = Math.max(0, r.top) + 1; y < Math.min(h, edge, r.bottom); y += 4) {
      const at = document.elementsFromPoint(x, y).find((e) => !e.closest(OWN));
      if (!at || !block.contains(at)) continue;
      seen += 4;
      first ||= y < r.top + 2;
    }
    return { seen, first };
  };
  const whole = (block: Element, el: Element | null) => {
    const r = el?.getBoundingClientRect();
    // (A line that's only heard is 1 px.)
    return !r || r.height < 2 || inSight(block, r).seen >= r.height - 4;
  };
  for (const block of blocks) {
    // In Radar's column the names come first, of one from abroad (radar/radar-column): the issuer's headline can lie below the end of a low card.
    const words = (block.closest("[data-names-first]") && block.querySelector("[data-named]")) || block.querySelector("[role=heading], h1, h3");
    const r = (words ?? block).getBoundingClientRect();
    if (!r.width) continue;
    const enough = Math.min(words ? Infinity : ENOUGH, r.height - (barred ? 4 : 12));
    const { seen, first } = inSight(block, r);
    // In very large letters a headline from abroad is taller than a phone: then its beginning is all that can be seen, with our own line above it.
    if (!sheet && r.height > h / 2 && first && seen > h / 3 && whole(block, block.querySelector("[data-named]"))) return true;
    // A phone's Radar panel can hide what holds already under a graver one that is still to come. The bar says both. (Beside a column it would lie over the column's own buttons, for good.) Not while the closed panel names it, whether or not this bar pushes that out of sight: or it would stay for good.
    const holds = sheet && block.closest("[data-slab]") && block.querySelector<HTMLElement>("[data-holds]");
    if (holds && !whole(block, holds) && !namedByPanel(holds.dataset.holds!)) continue;
    // The unseen strip over the sheet's handle (ui/sheet) takes some of the button too, where it is over it. There are two buttons, and one is hidden.
    const strip = sheet?.firstElementChild!.getBoundingClientRect();
    const under = (todo: Element) => {
      const { top, bottom, left, right } = todo.getBoundingClientRect();
      return strip && (top + 3 * bottom) / 4 > edge - (left < strip.right && right > strip.left ? strip.height : 0);
    };
    if (seen >= enough && ![...block.querySelectorAll("[data-todo]")].some(under)) return true;
  }
  return false;
}

/** How often it looks beside scrolling: a sheet, a dialog or another page may have come over the block. */
const LOOK_MS = 300;
/** A block that isn't there at all is still on its way, for this long. */
const COMING_MS = 2_500;

/** Where the bar goes: under the top bar, over a dialog, or nowhere. A native dialog is over everything: there it has to be inside. */
type Spot = null | "page" | "dialog" | HTMLElement;

/** `names`: of the lines that `blocks` finds only one that names this is the block, and without one there is nothing to be in sight of. */
function useSpot(blocks: string | null, names: string | null, sheetId: string | undefined, id: string | undefined): Spot {
  const [spot, setSpot] = useState<Spot>(null);
  useEffect(() => {
    if (!blocks) return;
    let missing = 0;
    let frame = 0;
    const look = () => {
      frame = 0;
      if (document.visibilityState !== "visible") return;
      const dialog = front();
      // The practice gives way to the real warning by itself (RealNotice), and that is the warning, as its own sheet is.
      if (dialog && (dialog.matches("[data-practice],[data-real-warning]") || (sheetId === id && dialog.querySelector("#warning-sheet-title")))) return setSpot(null);
      if (dialog) return setSpot(dialog instanceof HTMLDialogElement ? dialog : "dialog");
      const found = [...document.querySelectorAll(blocks)].filter((x) => !names || x.textContent!.includes(names));
      if (!found.length) {
        if (names) return setSpot(null);
        missing ||= Date.now();
        return setSpot(Date.now() - missing > COMING_MS ? "page" : null);
      }
      missing = 0;
      setSpot(blockSeen(found, !!document.querySelector(OWN)) ? null : "page");
    };
    const soon = () => (frame ||= requestAnimationFrame(look));
    soon();
    const timer = setInterval(soon, LOOK_MS);
    // Capturing: Radar's column and a dialog scroll by themselves.
    document.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
    };
  }, [blocks, names, sheetId, id]);
  return blocks ? spot : null;
}

/** The tab's title begins with the warning's name while it's on, also after the page has set another one. The practice's own stays: PRACTICE is its first word. */
function useTitled(name: string | null) {
  useEffect(() => {
    if (!name) return;
    const head = `${name} · `;
    const put = () => {
      if (!document.title.startsWith(head) && !document.querySelector("dialog[data-practice]")) document.title = head + document.title;
    };
    put();
    const watch = new MutationObserver(put);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      if (document.title.startsWith(head)) document.title = document.title.slice(head.length);
    };
  }, [name]);
}

/**
 * A warning to act on never goes out of sight: while its own block is scrolled away, or a sheet or a dialog is over it,
 * this slim bar says it, fixed at the top. Nobody can close it; it goes when the block is there again or the warning
 * ends. It lies over the page and moves nothing on it; a dialog, and a phone's sheet at its full height, begin below it
 * (`--over-h`, globals.css). A press opens what to do, or the text of one that is only beside the place.
 */
export function WarningInView({ model }: { model: OpeningModel }) {
  const t = useT();
  const { select } = useModeNav();
  const own = barOf(model);
  const wants = mayBeAbroad(model);
  const { Part: Abroad } = useKeptPart(loadAbroad, useAbroadLeads(model) && wants, true);
  const abroad = useAbroadBar();
  const bar = own ?? (wants ? abroad : null);
  const sheet = useWarningSheet((s) => s.view?.alert.id);
  // Its slab by its label; one beside the place is a line of the page; and the bar of the pages about something else.
  const label = bar?.level && t("Official warning: {name}", { name: bar.name });
  const spot = useSpot(bar && (!own ? `[data-red-bar], main [data-abroad-lead=${JSON.stringify(bar.id)}]` : label ? `[data-red-bar], main [aria-label=${JSON.stringify(label)}]` : "[data-red-bar], main [data-warning-line]"), own && !label ? own.name : null, sheet, bar?.id);
  const [box, height] = useHeight<HTMLDivElement>();
  useTitled(bar?.name ?? null);
  const el = useRef<HTMLDivElement>(null);
  const both = useCallback((d: HTMLDivElement | null) => ((el.current = d), box(d)), [box]);
  const [remRef, rem] = useHeight<HTMLSpanElement>();
  const inPage = spot === "page";
  const brief = useBriefBar(el, inPage ? (bar?.parts?.panel ?? bar?.parts?.name) : undefined, rem);
  const shown = !!bar && !!spot;
  useLayoutEffect(() => {
    if (!shown || !height) return;
    const { style, dataset } = document.documentElement;
    dataset.over = `${height}`;
    style.setProperty("--over-h", `${height}px`);
    return () => {
      delete dataset.over;
      style.removeProperty("--over-h");
    };
  }, [shown, height]);
  // It fades in when it comes, and not anew where it only changes its place, over a dialog.
  useLayoutEffect(() => {
    if (shown && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) el.current?.animate({ opacity: [0, 1] }, 150);
  }, [shown]);
  const press = () => {
    if (!bar) return;
    // What is open closes as with the Escape key, so that nothing lies over the steps.
    const dialog = front();
    (dialog?.querySelector("input, button") ?? dialog)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    if (dialog instanceof HTMLDialogElement) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    if (own?.level) return openWhatToDo(own.alert);
    if (own) return openWarningText(own.alert);
    // One from abroad: Radar's panel has the issuer's text, else its own place on the page, else Radar has it all.
    if (openWarnings(bar.id)) return;
    const block = document.querySelector(`main [data-abroad-lead=${JSON.stringify(bar.id)}]:not([data-brief])`);
    if (block) block.scrollIntoView();
    else select("severe");
  };
  const source = wants && Abroad && <Abroad model={model} />;
  if (!shown) return source || null;
  const drawn = (
    <div
      ref={both}
      data-warning-bar={bar.id}
      style={stripeOf(bar)}
      {...WARNING_LINE}
      onTouchStart={inPage ? (e) => swipeOn(e.nativeEvent) : undefined}
      className={cn(
        barSurface(bar.level),
        "fixed right-0 print:hidden forced-colors:border-b-2 forced-colors:border-[CanvasText]",
        // Fixed also with very large text, so it has to stay low: its words stop growing.
        "[--bar-title:min(1rem,24px)] [--bar-words:min(0.875rem,20px)]",
        inPage ? "top-[var(--topbar-h)] left-[var(--rail-w)] z-[36]" : "top-0 left-0 z-[95] pt-[env(safe-area-inset-top)]",
      )}
    >
      <span ref={remRef} aria-hidden className="invisible absolute text-[1rem] leading-none">
        &nbsp;
      </span>
      <BarButton bar={bar} brief={brief} onPress={press} leads={bar.level ? t("What to do now") : t("Read the warning")} className="pr-[max(12px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] sm:pl-[max(24px,env(safe-area-inset-left))]" />
    </div>
  );
  return (
    <>
      {source}
      {createPortal(drawn, spot instanceof HTMLElement ? spot : document.body)}
    </>
  );
}
