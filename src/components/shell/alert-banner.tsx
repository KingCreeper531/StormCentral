"use client";

import { useOpening } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { OpeningLead } from "../opening";
import { useWarningsAge } from "../opening/warnings-age";

/**
 * The place's warnings on the pages that aren't about the weather overhead
 * (UAV pilot, Angler, Air quality, and any mode without `drawsOwnAlerts`): the
 * same slab as on Daily and Radar, as one low bar above their own content.
 * Pressing it opens Radar; "What to do" and "Read the warning" open their
 * sheets here. Also a warned storm heading this way, and the note that
 * warnings can't be checked or are old. Nothing else on a quiet day.
 */
export function AlertBanner() {
  const t = useT();
  const setMode = useAppStore((s) => s.setMode);
  // Radar itself only has it while its own code can't be loaded: no way there from there.
  const onRadar = useAppStore((s) => s.mode === "severe");
  const model = useOpening({ estimate: false });
  const age = useWarningsAge(model);
  const { kind, alerts, storm } = model.opening;
  if (!alerts.length && !storm && kind !== "unknown" && !age) return null;
  return (
    <div className="overflow-hidden rounded-[var(--radius-panel)] [--focus-offset:-3px] print:rounded-none forced-colors:rounded-none">
      <OpeningLead model={model} size="bar" {...(!onRadar && { onPress: () => setMode("severe"), pressLabel: t("Open radar") })} />
    </div>
  );
}
