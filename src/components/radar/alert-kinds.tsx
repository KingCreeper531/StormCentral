"use client";

import { Check } from "lucide-react";
import { ALERT_CATEGORIES, type AlertCategory } from "@/lib/alerts";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import type { RadarSettings } from "@/store/app-store";

export const ALERT_KIND_LABEL: Record<AlertCategory, string> = {
  warning: "Other warnings",
  watch: "Watches",
  advisory: "Advisories",
  statement: "Statements",
  marine: "Marine",
  discussion: "SPC/WPC discussions",
};

/** Swatch colour per chip: a typical product of each kind. */
const KIND_SWATCH: Record<AlertCategory, string> = {
  warning: "#ff69b4",
  watch: "#ffff00",
  advisory: "#7b68ee",
  statement: "#ffe4b5",
  marine: "#d8bfd8",
  discussion: "#2f6bff",
};

/**
 * Which hazard-map polygons the radar maps draw next to storm-based
 * warnings, plus other countries' warnings. Chips, so all seven fit in a
 * narrow panel. `waiting`: the warnings themselves are off, so nothing is
 * ticked; picking a kind brings back the saved ones with it.
 */
export function AlertKindsPicker({
  settings,
  onChange,
  waiting = false,
  compact = false,
}: {
  settings: Pick<RadarSettings, "alertKinds" | "intlAlerts">;
  onChange: (r: Partial<RadarSettings>) => void;
  waiting?: boolean;
  compact?: boolean;
}) {
  const t = useT();
  const on = new Set(settings.alertKinds);
  const toggle = (k: AlertCategory) => onChange({ alertKinds: ALERT_CATEGORIES.filter((c) => (c === k ? waiting || !on.has(c) : on.has(c))) });
  const chip = (checked: boolean, label: string, swatch: string, onClick: () => void, key: string) => (
    <button
      key={key}
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 text-[0.75rem] transition-colors pointer-coarse:relative pointer-coarse:h-9 pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1 pointer-coarse:before:content-['']",
        compact ? "h-6" : "h-7",
        checked ? "border-line-strong bg-surface-3 text-ink" : "border-line bg-transparent text-ink-3 hover:text-ink",
      )}
    >
      <span aria-hidden className="size-2.5 shrink-0 rounded-[2px] border border-black/30" style={{ background: checked ? swatch : "transparent" }} />
      {label}
      {checked && <Check className="size-3 text-ink-3" aria-hidden />}
    </button>
  );
  return (
    <div role="group" aria-label={t("Hazard polygons")} className="flex flex-wrap gap-1.5">
      {ALERT_CATEGORIES.map((k) => chip(!waiting && on.has(k), t(ALERT_KIND_LABEL[k]), KIND_SWATCH[k], () => toggle(k), k))}
      {chip(!waiting && settings.intlAlerts, t("Canada & Germany"), "#dc2626", () => onChange({ intlAlerts: waiting || !settings.intlAlerts }), "intl")}
    </div>
  );
}
