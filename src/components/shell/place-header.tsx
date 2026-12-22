"use client";

import { Search } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useForecast } from "@/hooks/queries";
import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { appleKeyboard } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import type { FrameTone } from "./frame-tone";

const never = () => () => {};

/** The selected place's name as people see it: GPS without a town name is stored as "My location". */
export function usePlaceName(): string {
  const t = useT();
  const name = useAppStore((s) => s.location.name);
  return name === "My location" ? t("My location") : name;
}

/** The time at the selected place, or null until its forecast (and so its time zone) is here. */
export function usePlaceClock(): string | null {
  const t = useT();
  const zone = useForecast().data?.timezone;
  const now = useNow(60_000);
  return zone ? clockIn(zone, now, t.locale) : null;
}

/**
 * The place, its clock and the search, in one row (`--place-h`). Pressing
 * anywhere on it except the right slot opens the place search. From 768 px
 * Daily and Radar put it at the top of their own column (`ownPlaceHeader` in
 * modes/registry); every other page has it in the slim bar at the top. It
 * hides itself on phones, where the top bar has the place and the search.
 *
 * `<PlaceHeader tone="sky" right={<HidePanelButton />} />`
 */
export function PlaceHeader({ tone = "frame", right, className }: { tone?: FrameTone; right?: React.ReactNode; className?: string }) {
  const t = useT();
  const placeName = usePlaceName();
  const clock = usePlaceClock();
  const apple = useSyncExternalStore(never, appleKeyboard, () => false);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);

  return (
    <div
      className={cn(
        "@container relative hidden h-[var(--place-h)] shrink-0 items-center gap-[10px] pr-5 pl-6 [--focus-offset:-4px] [--text-sm:min(0.875rem,18px)] [--text-xs:min(0.75rem,15px)] md:flex",
        tone === "sky" ? "on-sky" : "on-frame",
        right ? "pr-[12px]" : undefined,
        className,
      )}
    >
      {/* The button lies under the text, so the clock is still read out on its own. */}
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        aria-label={t("Location: {name}. Search places", { name: placeName })}
        title={t("Search places")}
        className="peer absolute inset-0"
      />
      <span aria-hidden className="pointer-events-none relative min-w-0 grow truncate text-[21px] leading-[26px] font-[650] tracking-[-0.02em]">
        {placeName}
      </span>
      {/* The hint gives way to a long name, then the clock (still read out): what doesn't fit whole wraps out of its one-line box. */}
      {clock && (
        <span className="pointer-events-none relative flex h-[1.375rem] min-w-0 shrink-[999] flex-wrap justify-end overflow-hidden text-sm leading-[1.375rem] whitespace-nowrap text-ink-2 tabular">
          <span aria-hidden className="h-full w-px" />
          <time>{clock}</time>
        </span>
      )}
      <span aria-hidden className="pointer-events-none relative hidden h-[1.375rem] min-w-0 shrink-[99999] flex-wrap justify-end overflow-hidden pointer-fine:flex">
        <span className="h-full w-px" />
        <kbd className="rounded-[5px] border border-line px-1.5 font-sans text-xs leading-5 whitespace-nowrap text-ink-2">{apple ? "⌘K" : "Ctrl K"}</kbd>
      </span>
      <Search className="pointer-events-none relative size-[19px] shrink-0 text-ink-2 transition-colors peer-hover:text-ink" aria-hidden />
      {right && <div className="relative flex shrink-0 items-center">{right}</div>}
    </div>
  );
}
