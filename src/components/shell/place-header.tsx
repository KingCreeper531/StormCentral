"use client";

import { Search } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useForecast } from "@/hooks/queries";
import { useNow } from "@/hooks/use-now";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { appleKeyboard } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { fitName } from "./fit";
import { usePagePlace } from "./page-place";
import type { FrameTone } from "./frame-tone";

const never = () => () => {};

/** The selected place's name as people see it: GPS without a town name is stored as "My location". */
export function usePlaceName(): string {
  const t = useT();
  const name = useAppStore((s) => s.location.name);
  return name === "My location" ? t("My location") : name;
}

/** "Example: Norman, OK" while the place on screen is one nobody chose, else null. */
export function useExampleTitle(): string | null {
  const t = useT();
  const place = usePlaceName();
  return useAppStore((s) => isExample(s.location)) ? t("Example: {place}", { place }) : null;
}

/** What the top of the page names: the selected place, or the one the page is about (page-place), whose clock isn't known here. */
export function useTopPlace(): { name: string; own: boolean } {
  const selected = usePlaceName();
  const other = usePagePlace((s) => s.name);
  return { name: other ?? selected, own: !other };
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
export function PlaceHeader({ tone = "frame", name, right, className }: { tone?: FrameTone; /** In place of the name as it stands here (radar/column-name). */ name?: React.ReactNode; right?: React.ReactNode; className?: string }) {
  const t = useT();
  const { name: placeName, own } = useTopPlace();
  const selectedClock = usePlaceClock();
  const clock = own ? selectedClock : null;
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
        data-place-search
        onClick={() => setPaletteOpen(true)}
        aria-label={t("Location: {name}. Search places", { name: placeName })}
        title={t("Search places")}
        className="peer absolute inset-0"
      />
      {name ?? (
        <span aria-hidden data-place-name="header" className="pointer-events-none relative line-clamp-2 min-w-0 grow leading-[1.2] font-[650] tracking-[-0.02em]" style={{ fontSize: fitName(placeName, "21px", "6.4cqi", "80px") }}>
          {placeName}
        </span>
      )}
      {clock && <time className="pointer-events-none relative shrink-0 text-sm whitespace-nowrap text-ink-2 tabular @max-[16rem]:sr-only">{clock}</time>}
      {/* The hint gives way to a long name: when it doesn't fit whole it wraps out of its one-line box. */}
      <span aria-hidden className="pointer-events-none relative hidden h-[1.375rem] min-w-0 shrink-[99999] flex-wrap justify-end overflow-hidden pointer-fine:flex">
        <span className="h-full w-px" />
        <kbd className="inline-flex h-full items-center rounded-[5px] border border-line px-1.5 font-sans text-xs leading-none whitespace-nowrap text-ink-2">{apple ? "⌘K" : "Ctrl K"}</kbd>
      </span>
      <Search className="pointer-events-none relative size-[19px] shrink-0 text-ink-2 transition-colors peer-hover:text-ink" aria-hidden />
      {right && <div className="relative flex shrink-0 items-center">{right}</div>}
    </div>
  );
}
