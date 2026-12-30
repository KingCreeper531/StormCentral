"use client";

import { TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { useHeight } from "@/hooks/use-height";
import { useLasting } from "@/hooks/use-lasting";
import { useWarned } from "@/hooks/use-warned";
import { useOpening } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { WARNING_LINE } from "@/lib/first-visit";
import { describeWarning } from "@/lib/opening";
import { slabLevel } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { makeRoom, rememberRoom } from "@/lib/red-room";
import { Announcer } from "../opening/opening-host";
import { useWarningsAge } from "../opening/warnings-age";
import { usePagePlace } from "./page-place";
import { useAbroadBar } from "./abroad-bar";
import { BarButton, barOf, barSurface, mayBeAbroad, stripeOf, WarningInView } from "./warning-in-view";
import { usePlaceName } from "./place-header";
import { useModeNav } from "./use-mode-nav";

const BAR =
  "fixed max-[17rem]:absolute top-[var(--topbar-h)] right-0 left-[var(--rail-w)] z-[35] transition-transform duration-200 starting:-translate-y-full print:hidden forced-colors:border-b-2 forced-colors:border-[CanvasText]";
const SIDES = "pr-[max(12px,env(safe-area-inset-right))] pl-[max(16px,var(--safe-l))] sm:pl-[max(24px,var(--safe-l))]";

/** An answer is usually here by then, and the bar would only flash. */
const CHECKING_MS = 800;

/** Pages that tell of warnings: these say that they're being checked, too. */
const TELLS = /^\/(alerts|history|community)(\/|$)/;

/** Pages about the app and other people's stories: they don't answer for the weather here, and stay silent when warnings can't be checked. */
const SILENT = /^\/(settings|news|login|register|forgot-password|reset-password)(\/|$)/;

/**
 * What the page may go by (sign-in/layout shows its old storm only where there's surely no warning). Null when nobody
 * knows, also on the pages where this bar keeps quiet about that. `unsure`: they can't be checked, or are old.
 */
export const warnedHere = (px: number, unsure: boolean): "yes" | "no" | null => (px ? "yes" : unsure ? null : "no");

/**
 * A warning to act on, for the place or a tornado's right beside it, on the pages that are about something else (settings, news, the spotters, the records):
 * one low bar under the top bar, with what to do and until when. A press opens Radar, which has the rest. By the rules
 * of the opening (hooks/use-opening), and told to screen readers once a visit, as there. When warnings can't be checked
 * or are old, a quiet line says so in its place: an empty top would read as "none". Over a dialog, the same bar
 * (./warning-in-view).
 * `told`: the page has a voice for warnings already (OpeningHost), which says nothing of the example's.
 */
export function RedBar({ told = false }: { told?: boolean }) {
  const t = useT();
  const { select } = useModeNav();
  const model = useOpening({ estimate: false });
  useWarned(told ? null : model);
  const [box, height] = useHeight<HTMLDivElement>();
  const abroad = useAbroadBar();
  const near = barOf(model) ?? (mayBeAbroad(model) ? abroad : null);
  // The page's top names another place: then the bar says whose warning it is.
  const name = usePlaceName();
  const whose = usePagePlace((s) => s.name != null) && `${name}: `;
  // Of the example's place: it names the place and asks, instead of telling them.
  const { example, alerts } = model.opening;
  const theirs = example ? alerts.find((a) => slabLevel(a) === "red") : undefined;
  const red = theirs ? describeWarning(theirs, model.place, model.say, { applies: true, alerts }) : null;
  const bar = red
    ? { id: red.alert.id, alert: red.alert, level: red.level, title: `${example}: ${[red.name, red.until].filter(Boolean).join(" ")}`, words: `${t("Are you there?")} ${red.action}.${red.outside ? ` ${red.outside}` : ""}` }
    : near && { ...near, words: (whose || "") + near.words };
  const path = usePathname();
  const silent = SILENT.test(path);
  // (Of the example's place nothing is told but a red warning.)
  const checking = useLasting(TELLS.test(path) && model.opening.kind === "checking" && !model.opening.example, CHECKING_MS);
  const age = useWarningsAge(model);
  const unchecked = silent ? null : model.opening.kind === "unknown" ? `${model.opening.notice!.title}.` : checking ? `${model.opening.notice!.title}. ${model.opening.notice!.detail}` : age && `${age}.`;
  const shown = bar ?? unchecked;
  const px = shown ? height : 0;
  // Not measured yet, or not known: whatever room there is stays.
  const waits = shown ? !height : model.opening.kind === "checking";
  const known = warnedHere(px, model.unanswered || !!age);
  // (NaN where one from abroad gives no end: then the next page keeps no room for it.)
  const until = bar && Date.parse(("ends" in bar ? bar.ends : (bar.alert.ends ?? bar.alert.expires)) ?? "");
  const { lat, lon } = model.place;
  useLayoutEffect(() => {
    if (waits) return;
    makeRoom(px);
    rememberRoom(until && px ? { until, px, lat, lon, wide: window.innerWidth } : null);
    const { dataset } = document.documentElement;
    if (known) dataset.warnedHere = known;
    return () => void delete dataset.warnedHere;
  }, [px, waits, until, lat, lon, known]);
  // The next page takes over with its own, or has no use for the room.
  useEffect(() => () => void setTimeout(() => document.querySelector("[data-red-bar]") || makeRoom(0)), []);
  return (
    <>
      {(!told || theirs) && <Announcer model={model} unchecked={!silent || !!theirs} age={theirs && bar ? `${bar.title}. ${bar.words}` : age} />}
      {unchecked && !bar && (
        <div ref={box} data-red-bar role={told ? "status" : undefined} className={cn(BAR, SIDES, "on-frame flex min-h-11 items-center gap-2.5 border-b border-line py-1.5 text-[0.875rem] leading-5")}>
          <TriangleAlert className="size-[1.1875rem] shrink-0 text-est max-[17rem]:hidden" aria-hidden />
          <span className="min-w-0 font-medium">
            {whose}
            {unchecked}{" "}
            <button type="button" aria-disabled={model.retrying} onClick={() => !model.retrying && model.retry()} className="relative font-[650] whitespace-nowrap underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] aria-disabled:opacity-60">
              {t("Try again")}
            </button>
          </span>
        </div>
      )}
      {bar && (
        <div
          ref={box}
          data-red-bar={bar.id}
          // With very large text it would keep a third of a phone for itself: then it goes along with the page, and the slim one takes over.
          className={cn(BAR, barSurface(bar.level))}
          style={stripeOf(bar)}
          {...WARNING_LINE}
        >
          <BarButton bar={bar} onPress={() => select("severe")} leads={t("Open radar")} className={SIDES} />
        </div>
      )}
      {!theirs && <WarningInView model={model} />}
    </>
  );
}
