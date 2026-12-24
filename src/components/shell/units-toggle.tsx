"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { switchTemperature } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { onRovingKey } from "../ui/roving";
import { Segmented } from "../ui/segmented";

const OPTIONS = [
  { value: "F", label: "°F" },
  { value: "C", label: "°C" },
] as const;

/** °F / °C switch in the account menu, where the rail has no room for its own (and on phones). */
export function UnitsToggle({ className, stretch }: { className?: string; stretch?: boolean }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const setUnits = useAppStore((s) => s.setUnits);
  return (
    <Segmented
      ariaLabel={t("Temperature units")}
      size="sm"
      stretch={stretch}
      value={units.temp}
      onChange={(v) => setUnits(switchTemperature(units, v))}
      options={[...OPTIONS]}
      className={className}
    />
  );
}

/** The same switch in the rail: side by side, or stacked on touch screens so each half is 44 px tall. */
export function RailUnits({ className }: { className?: string }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const setUnits = useAppStore((s) => s.setUnits);
  return (
    <div
      role="radiogroup"
      aria-label={t("Temperature units")}
      onKeyDown={(e) => onRovingKey(e, "radio")}
      className={cn("flex shrink-0 overflow-hidden rounded-[7px] border border-line [--text-xs:min(0.75rem,13.5px)] pointer-coarse:w-[62px] pointer-coarse:flex-col", className)}
    >
      {OPTIONS.map((o) => {
        const on = o.value === units.temp;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => setUnits(switchTemperature(units, o.value))}
            className={cn(
              "h-[30px] w-[31px] text-xs font-semibold transition-colors pointer-coarse:h-11 pointer-coarse:w-full",
              on ? "bg-surface-3 text-ink forced-colors:underline" : "text-ink-2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
