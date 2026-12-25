"use client";

import type { OpeningModel } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { CheckLine } from "./notes";
import { OpeningLead, type Size } from "./opening";
import { PAD } from "./parts";
import type { Mapped } from "./rotation-key";
import { StormTracking } from "./storm-tracking";

/**
 * The whole opening for a column, in order: what leads, the other alerts, the
 * storm tracking list, and at the foot what is known about warnings.
 *
 * `children` is what the column shows when nothing leads (Daily's large
 * temperature): on a quiet day, while checking, and where the National
 * Weather Service has no say. `m.tone` is the surface it sets.
 */
export function Opening({
  model: m,
  size = "auto",
  mapped = true,
  forecastBelow = false,
  className,
  children,
}: {
  model: OpeningModel;
  size?: Size;
  mapped?: Mapped;
  /** The forecast is on this page too: say it's still up to date when warnings can't be checked and it is. */
  forecastBelow?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const t = useT();
  const o = m.opening;
  const leads = o.warning || o.kind === "unknown" || o.kind === "storm";
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col", m.tone === "sky" ? "on-sky" : "on-frame", className)}>
      <OpeningLead model={m} size={size} mapped={mapped} />
      {!leads && children}
      <StormTracking model={m} mapped={mapped} className={cn("grow", (o.kind === "storm" || o.kind === "unknown") && "border-t border-line")} />
      <div className={cn("mt-auto", PAD)}>
        <CheckLine model={m} />
        {o.kind === "unknown" && forecastBelow && m.forecastFresh && <p className="border-t border-line pt-[13px] pb-[15px] text-[0.90625rem] leading-5 text-ink-2">{t("The forecast below is still up to date.")}</p>}
      </div>
    </div>
  );
}
