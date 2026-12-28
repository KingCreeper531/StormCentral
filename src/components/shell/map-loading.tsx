"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { useIsDesktop, useMediaQuery } from "@/hooks/use-media-query";
import { useOpening } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { SLOW_AFTER_MS, SLOW_WORDS, wordsIn, WORDS_AFTER_MS } from "@/lib/loading-words";
import { cn } from "@/lib/utils";
import { CheckLine, OpeningLead } from "../opening";
import { SHORT_QUERY, useColumnWidth, useLowColumn } from "../radar/column-size";
import { warningSaid } from "./mode-parts";
import { PlaceHeader } from "./place-header";
import { wordsLeft } from "./use-shown-mode";

/** Map-first modes load into the full area between the bars. It says so only when it takes long (lib/loading-words). */
export function MapLoading() {
  const t = useT();
  // On opening, the words the head's script has written already, in its language: ours come seconds later on a slow line, and it would say it in English in between.
  const [{ said, slow, wait }] = useState(() => {
    if (typeof document === "undefined") return { wait: WORDS_AFTER_MS };
    const { dataset, style } = document.documentElement;
    const words = (name: string) => dataset.opening && style.getPropertyValue(name).trim().slice(1, -1);
    return { said: words("--opening-words"), slow: words("--opening-slow"), wait: wordsLeft(performance.now()) ?? wordsIn(!!dataset.opening, performance.now()) };
  });
  return (
    <div className="absolute inset-0 grid place-items-center bg-[var(--map-ground,var(--color-canvas))]">
      {/* The head's script has said so already: these take their place. */}
      <p className={cn("label rounded-md bg-surface-2 px-2.5 py-1.5", wait > 0 && "animate-[air-in_0.3s_both]")} style={{ animationDelay: `${wait}ms` }}>{said || t("Loading map")}</p>
      <p className="label absolute inset-x-4 top-[calc(50%+1.5rem)] animate-[air-in_0.3s_both] text-center text-pretty" style={{ animationDelay: `${wait + SLOW_AFTER_MS}ms` }}>{slow || t(SLOW_WORDS)}</p>
    </div>
  );
}

/** The page takes this one's place: a keyboard that is on one of the warning's buttons goes on to the same button there. */
function useKeepsFocus() {
  useLayoutEffect(
    () => () => {
      const on = document.activeElement;
      if (!(on instanceof HTMLButtonElement) || !on.closest("[data-radar-loading]")) return;
      const words = on.textContent;
      setTimeout(() => {
        if (document.activeElement !== document.body) return;
        [...document.querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === words)?.focus({ preventScroll: true });
      });
    },
    [],
  );
}

/**
 * The radar while its code comes in, once the place is known: what leads (its warning, or that warnings can't be
 * checked) is there already, where the page will have it. On a slow line, or coming from Daily, that takes seconds,
 * and nobody waits those for a tornado warning. Screen readers hear of it from OpeningHost, as always.
 */
export function RadarLoading() {
  const desktop = useIsDesktop();
  const short = useMediaQuery(SHORT_QUERY);
  const low = useLowColumn();
  const width = useColumnWidth();
  const model = useOpening();
  useKeepsFocus();
  const known = model.opening.kind !== "checking";
  useEffect(() => {
    if (!known) return;
    // Once it's on the screen: putting the page together keeps a phone from drawing for a second.
    const frame = requestAnimationFrame(() => setTimeout(warningSaid));
    return () => cancelAnimationFrame(frame);
  }, [known]);
  if (!desktop || short)
    return (
      <>
        <MapLoading />
        <div data-radar-loading className={cn("on-frame absolute overflow-hidden", desktop ? "map-card empty:hidden top-3 left-3 w-[360px]" : "inset-x-0 top-0")}>
          <OpeningLead model={model} size="bar" />
        </div>
      </>
    );
  return (
    <div data-radar-loading className="absolute inset-0 flex">
      <div className="on-frame relative z-10 shrink-0 overflow-y-auto border-r border-line [--bar-beside:9.75rem] [--bar-pl:1.5rem]" style={{ width }}>
        <PlaceHeader className="border-b border-line" />
        <OpeningLead model={model} size={low ? "bar" : "full"} />
        <CheckLine model={model} className="border-t-0 px-4 md:px-6" />
      </div>
      <div className="relative flex-1">
        <MapLoading />
      </div>
    </div>
  );
}
