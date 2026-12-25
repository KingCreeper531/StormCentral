"use client";

import { useT } from "@/lib/i18n/use-t";
import { switchTemperature } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { Segmented } from "../ui/segmented";
import { OPTIONS } from "./rail-units";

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
