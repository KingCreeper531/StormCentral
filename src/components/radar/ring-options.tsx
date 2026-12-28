"use client";

import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { RING_STEPS } from "@/lib/range-rings";
import type { RadarSettings } from "@/store/app-store";
import { Toggle } from "../ui/toggle";
import { Segmented } from "../ui/segmented";

/** The rings' spacing and bearing lines: one choice for the radar map and every Professional mode panel. */
export function RingOptions({ settings, onChange, children }: { settings: Pick<RadarSettings, "ringStep" | "ringSpokes">; onChange: (r: Partial<RadarSettings>) => void; children: React.ReactNode }) {
  const t = useT();
  const fmt = useFormat();
  return (
    <div className="space-y-1 py-2.5">
      <Segmented
        ariaLabel={t("Range ring spacing")}
        size="sm"
        stretch
        value={settings.ringStep}
        onChange={(ringStep) => onChange({ ringStep })}
        options={RING_STEPS.map((n) => ({ value: n, label: <span className="tabular">{`${n}\u00a0${fmt.units.distance}`}</span> }))}
      />
      <Toggle label={t("Bearing lines every 30°")} checked={settings.ringSpokes} onChange={(ringSpokes) => onChange({ ringSpokes })} />
      <p className="label">{children}</p>
    </div>
  );
}
