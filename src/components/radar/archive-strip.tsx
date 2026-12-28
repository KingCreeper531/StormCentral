"use client";

import { ChevronLeft, ChevronRight, History } from "lucide-react";
import type { PlaceZone } from "@/lib/clock";
import { trueNow } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { ARCHIVE_START, archiveTime } from "@/lib/radar/archive";
import { ARCHIVE_EVENTS } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { fmtIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";
import { ReplayIn3d } from "./see-in-3d";

/** "May 20, 2013, 3:00 PM CDT": an archive time, always with its date and zone. */
export function archiveLabel(at: number, timeZone: PlaceZone, locale?: string): string {
  const opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try {
    return fmtIn(timeZone, opts, locale).format(at);
  } catch {
    return fmtIn(undefined, opts, locale).format(at);
  }
}

/** The strip goes with a press of its own: from a keyboard on to the map, not back to the top of the page. */
const onToMap = (e: React.MouseEvent) => void (!e.detail && useAppStore.getState().archiveAt == null && document.querySelector<HTMLElement>(".maplibregl-canvas")?.focus({ preventScroll: true }));

/** Move the archive time by `ms`; past now, back to live. */
function shiftArchive(ms: number) {
  const { archiveAt, setArchiveAt } = useAppStore.getState();
  if (archiveAt == null) return;
  const next = archiveAt + ms;
  setArchiveAt(next >= trueNow() ? null : Math.max(ARCHIVE_START, next));
}

/** While looking back: when, an hour either way, and the way back to live. */
export function ArchiveStrip({
  timeZone,
  onPick,
  variant = "overlay",
  className,
}: {
  timeZone?: PlaceZone;
  onPick?: () => void;
  /** "inline": in a toolbar rather than over the map. */
  variant?: "overlay" | "inline";
  className?: string;
}) {
  const t = useT();
  const archiveAt = useAppStore((s) => s.archiveAt);
  const setArchiveAt = useAppStore((s) => s.setArchiveAt);
  if (archiveAt == null) return null;
  const overlay = variant === "overlay";
  // At its own moment only: an hour later the storm is somewhere else.
  const event = ARCHIVE_EVENTS.find((e) => archiveTime(e.at) === archiveAt);
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-1 py-1 pr-1 pl-2.5 text-xs [--spacing:4px]",
        overlay ? "overlay flex-wrap" : "rounded-[var(--radius-control)] border border-line bg-surface-2 py-0.5",
        className,
      )}
    >
      <History className="size-3.5 shrink-0 text-accent" aria-hidden />
      {/* On a phone the zoom buttons share its row: then the hour goes on a second line instead of being cut off, and
          with large text the buttons go under the date. */}
      <button type="button" onClick={onPick} className={cn("min-w-0 px-1 text-left font-medium text-ink tabular hover:underline", overlay ? "max-w-max grow-[999] basis-[5.5rem] leading-tight" : "truncate")} title={t("Pick another time")}>
        {archiveLabel(archiveAt, timeZone, t.locale)}
      </button>
      <div className="flex shrink-0 grow items-center gap-1">
        <IconButton size="sm" label={t("An hour earlier")} onClick={() => shiftArchive(-3_600_000)} disabled={archiveAt <= ARCHIVE_START}>
          <ChevronLeft className="size-4" aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t("An hour later")} onClick={(e) => {
            shiftArchive(3_600_000);
            onToMap(e);
          }}>
          <ChevronRight className="size-4" aria-hidden />
        </IconButton>
        <Button size="sm" variant="primary" className="ml-auto" onClick={(e) => {
            setArchiveAt(null);
            onToMap(e);
          }}>
          {t("Live")}
        </Button>
      </div>
      {overlay && event && <ReplayIn3d event={event} />}
    </div>
  );
}
