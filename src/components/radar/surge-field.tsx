"use client";

import { useT } from "@/lib/i18n/use-t";
import { SURGE_MAPS, type SurgeMap } from "@/lib/surge/when";

/** Layer menu: the storm surge forecast while a warning is open, or what a hurricane of one category could do. */
export function SurgeField({ value, blocked, className, onChange }: { value: SurgeMap; /** Why there's none on this map. */ blocked: string | false; className: string; onChange: (v: SurgeMap) => void }) {
  const t = useT();
  return (
    <div className="py-2.5">
      <label htmlFor="surge-map" className="label mb-1.5 block">
        {t("Storm surge")}
      </label>
      <select id="surge-map" value={value} onChange={(e) => onChange(e.target.value as SurgeMap)} className={className}>
        {SURGE_MAPS.map((m) => (
          <option key={m} value={m}>
            {m === "auto" ? t("Forecast, while a surge warning is open") : m === "off" ? t("Off") : t("If a category {n} hits", { n: m })}
          </option>
        ))}
      </select>
      <p className="label mt-1.5">
        {blocked && value !== "off"
          ? blocked
          : value === "auto"
            ? t("How high the sea may stand above the ground, from the National Hurricane Center, while a storm surge watch or warning is open. There is no such map for a coastal flood warning.")
            : value === "off"
              ? t("The words in a storm surge warning stay.")
              : t("Not a forecast and not now: the highest the sea can get at each place in any hurricane of that strength. While a storm surge watch or warning is open, the map shows the forecast instead.")}
      </p>
    </div>
  );
}
