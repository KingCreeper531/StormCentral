"use client";

import type { PlaceZone } from "@/lib/clock";
import { useState } from "react";
import { useNow } from "@/hooks/use-now";
import { useIn48 } from "@/hooks/use-in48";
import { useT } from "@/lib/i18n/use-t";
import { zoneFor } from "@/lib/clock";
import { ARCHIVE_START, archiveTime } from "@/lib/radar/archive";
import { fromWallTime, toWallTime } from "@/lib/radar/archive-clock";
import { ARCHIVE_EVENTS, type ArchiveEvent } from "@/lib/radar/archive-events";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";

const INPUT =
  "h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2.5 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11";

/**
 * Pick a past time to look at: a date and time (read in the location's zone,
 * like every other time on screen), or one of the storms worth seeing again.
 * `onEvent` frames the storm on the map.
 */
export function ArchivePicker({ timeZone, onEvent, className }: { timeZone?: PlaceZone; onEvent?: (e: ArchiveEvent) => void; className?: string }) {
  const t = useT();
  const archiveAt = useAppStore((s) => s.archiveAt);
  const setArchiveAt = useAppStore((s) => s.setArchiveAt);
  const outside = useIn48(useAppStore((s) => s.location)) === false;
  const zone = zoneFor(timeZone);
  const now = useNow(60_000);
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const value = draft ?? (archiveAt != null ? toWallTime(archiveAt, zone) : "");
  const event = ARCHIVE_EVENTS.find((e) => archiveTime(e.at) === archiveAt);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const at = archiveTime(fromWallTime(value, zone));
    setBad(at == null);
    if (at == null) return;
    setDraft(null);
    setArchiveAt(at);
  };

  return (
    <div className={cn("space-y-3 text-sm", className)}>
      <form onSubmit={submit} className="space-y-1.5">
        <label htmlFor="archive-time" className="label block">
          {t("Date and time")}
        </label>
        <div className="flex gap-2">
          <input
            id="archive-time"
            type="datetime-local"
            className={INPUT}
            min={toWallTime(ARCHIVE_START, zone)}
            max={toWallTime(now, zone)}
            value={value}
            onChange={(e) => {
              setDraft(e.target.value);
              setBad(false);
            }}
            aria-invalid={bad || undefined}
          />
          <Button type="submit" disabled={!value}>
            {t("Show")}
          </Button>
        </div>
        {bad && <p className="text-xs text-nogo">{t("Pick a time from 1995 to now.")}</p>}
      </form>

      <div className="space-y-1.5">
        <label htmlFor="archive-event" className="label block">
          {t("Notable storms")}
        </label>
        <select
          id="archive-event"
          className={INPUT}
          value={event?.id ?? ""}
          onChange={(e) => {
            const ev = ARCHIVE_EVENTS.find((x) => x.id === e.target.value);
            if (!ev) return;
            setDraft(null);
            setBad(false);
            setArchiveAt(archiveTime(ev.at));
            onEvent?.(ev);
          }}
        >
          <option value="">{t("Choose a storm")}</option>
          {ARCHIVE_EVENTS.map((e) => (
            <option key={e.id} value={e.id}>
              {t(e.name)}
            </option>
          ))}
        </select>
      </div>

      <p className="text-xs text-ink-3">
        {t("The national mosaic and warnings go back to 1995, storm reports to the mid-2000s. Professional mode adds each radar's own scans: Level II from 1995, Level III from 2020.")}
        {outside && ` ${t("The mosaic has the lower 48 states only.")}`}
      </p>
      {archiveAt != null && (
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            setDraft(null);
            setArchiveAt(null);
          }}
        >
          {t("Back to live")}
        </Button>
      )}
    </div>
  );
}
