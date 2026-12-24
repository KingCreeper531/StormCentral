"use client";

import { ChevronRight, Siren } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";
import { useHeight } from "@/hooks/use-height";
import { useOpening } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { WARNING_LINE } from "@/lib/first-visit";
import { makeRoom, rememberRoom } from "@/lib/red-room";
import { Announcer } from "../opening/opening-host";
import { useModeNav } from "./use-mode-nav";

/**
 * A red warning for the place, on the pages that are about something else (settings, news, the spotters, the records):
 * one low bar under the top bar, with what to do and until when. A press opens Radar, which has the rest. By the rules
 * of the opening (hooks/use-opening), and told to screen readers once a visit, as there.
 */
/** `told`: the page has a voice for warnings already (OpeningHost). */
export function RedBar({ told = false }: { told?: boolean }) {
  const t = useT();
  const { select } = useModeNav();
  const model = useOpening({ estimate: false });
  const [box, height] = useHeight<HTMLDivElement>();
  const w = model.opening.warning;
  const red = w?.level === "red" ? w : null;
  const px = red ? height : 0;
  // Not measured yet, or not known: whatever room there is stays.
  const waits = red ? !height : model.opening.kind === "checking";
  const until = red && Date.parse(red.alert.ends ?? red.alert.expires);
  const { lat, lon } = model.place;
  useLayoutEffect(() => {
    if (waits) return;
    makeRoom(px);
    rememberRoom(until && px ? { until, px, lat, lon, wide: window.innerWidth } : null);
  }, [px, waits, until, lat, lon]);
  // The next page takes over with its own, or has no use for the room.
  useEffect(() => () => void setTimeout(() => document.querySelector("[data-red-bar]") || makeRoom(0)), []);
  return (
    <>
      {!told && <Announcer model={model} redOnly />}
      {red && (
        <div
          ref={box}
          data-red-bar
          // With very large text it would keep a third of a phone for itself: then it goes along with the page.
          className="on-warn fixed max-[17rem]:absolute top-[var(--topbar-h)] right-0 left-[var(--rail-w)] z-[35] transition-transform duration-200 starting:-translate-y-full print:hidden forced-colors:border-b-2 forced-colors:border-[CanvasText]"
        >
          <button
            type="button"
            {...WARNING_LINE}
            onClick={() => select("severe")}
            className="flex min-h-11 w-full items-center gap-2 py-1.5 pr-[max(12px,env(safe-area-inset-right))] pl-[max(16px,var(--safe-l))] text-left [--focus-offset:-3px] sm:pl-6"
          >
            <Siren className="size-[1.1875rem] shrink-0 max-[17rem]:hidden" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 leading-5">
              <span className="text-base font-bold tracking-[-0.01em]">{red.action}</span>
              <span className="text-[0.875rem] font-medium">{[red.name, red.until].filter(Boolean).join(" ")}</span>
            </span>
            <span className="sr-only">. {t("Open radar")}</span>
            <ChevronRight className="size-[1.125rem] shrink-0 max-[17rem]:hidden" aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
