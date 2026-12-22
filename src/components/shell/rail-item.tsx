import { cn } from "@/lib/utils";

/**
 * One row of the rail: an icon over its label. The label goes at `rail-short`
 * (globals.css), so give the row a `title`; the label stays for screen readers.
 * Plain rounded-lg, not the control radius: pill themes would make it an oval.
 */
export const railItem = (on = false) =>
  cn(
    "group/item relative flex h-[54px] w-full shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-xs leading-[1.18] whitespace-nowrap [--text-xs:min(0.75rem,13.5px)] transition-colors rail-short:h-11",
    on ? "bg-surface-3 font-semibold text-ink forced-colors:border-2" : "font-medium text-ink-2 hover:bg-surface-2 hover:text-ink",
  );

/** The longest text that fits the rail's width at full size ("Air quality"). */
export const RAIL_CHARS = 11;

/** A row's label. Longer words, as in Spanish ("Configuración"), are set a little smaller and tighter to stay on one line, and in the text font where a theme sets labels in mono. */
export function RailLabel({ children }: { children: string }) {
  return <span className={cn("max-w-full truncate rail-short:sr-only", children.length > RAIL_CHARS && "font-sans text-[min(0.6875rem,11.5px)] tracking-[-0.03em]")}>{children}</span>;
}
