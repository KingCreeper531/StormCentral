"use client";

import { useOpening } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { OpeningLead } from "../opening";

/**
 * The place's warnings on the pages that aren't about the weather overhead
 * (UAV pilot, Angler, Air quality, and any mode without `drawsOwnAlerts`): the
 * same slab as on Daily and Radar, as one low bar above their own content.
 * Pressing it opens Radar; "What to do" and "Read the warning" open their
 * sheets here. Also a warned storm heading this way, and the note that
 * warnings can't be checked. Nothing on a quiet day.
 */
export function AlertBanner() {
  const t = useT();
  const setMode = useAppStore((s) => s.setMode);
  const model = useOpening({ estimate: false });
  const { kind, alerts, storm } = model.opening;
  if (!alerts.length && !storm && kind !== "unknown") return null;
  return (
    <div className="overflow-hidden rounded-[var(--radius-panel)] [--focus-offset:-3px] print:rounded-none forced-colors:rounded-none">
      <OpeningLead model={model} size="bar" onPress={() => setMode("severe")} pressLabel={t("Open radar")} />
      {model.opening.warning && storm && (
        <p className="on-frame px-4 py-2 text-[0.84375rem] leading-[1.125rem]">
          <b className="font-semibold">{storm.title}.</b> <span className="text-ink-2">{`${storm.detail} ${storm.note}`}</span>
        </p>
      )}
    </div>
  );
}
