import { cn } from "@/lib/utils";

/**
 * One row of the rail: an icon over its label. The label goes at `rail-short`
 * (globals.css), so give the row a `title`; the label stays for screen readers.
 * Plain rounded-lg, not the control radius: pill themes would make it an oval.
 */
export const railItem = (on = false) =>
  cn(
    "group/item relative flex h-[54px] w-full shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-xs leading-[14px] whitespace-nowrap transition-colors rail-short:h-11",
    on ? "bg-surface-3 font-semibold text-ink" : "font-medium text-ink-2 hover:bg-surface-2 hover:text-ink",
  );

export const RAIL_LABEL = "max-w-full truncate rail-short:sr-only";
