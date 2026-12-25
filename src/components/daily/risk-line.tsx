"use client";

import { TriangleAlert } from "lucide-react";
import { useT } from "@/lib/i18n/use-t";
import { SPC_CATEGORICAL } from "@/lib/feeds/parse";
import { cn } from "@/lib/utils";
import type { OutsideProps } from "./outside-when-needed";
import { useSevereRisk } from "./severe-risk-panel";

/** Under "Thunderstorms possible, little chance of rain today.": that they could be severe, where the Storm Prediction Center has a Slight Risk or more. Few storms can be the worst ones. */
export function RiskLine({ className }: Pick<OutsideProps, "className">) {
  const t = useT();
  const { level, state } = useSevereRisk();
  const rank = level?.properties.rank ?? 0;
  if (state !== "shown" || rank < SPC_CATEGORICAL.SLGT.rank) return null;
  return (
    <div className={cn("flex items-start gap-2 text-ink", className)}>
      <TriangleAlert className="mt-px size-[1.125rem] shrink-0" aria-hidden />
      <p className="min-w-0">
        <b className="block text-base leading-[1.3125rem] font-semibold">{t("They could be severe.")}</b>
        <span className="block text-[0.84375rem] leading-[1.1875rem] text-ink-2">
          {t(level!.properties.name)}, {t("level {n} of 5", { n: rank - 1 })}
        </span>
      </p>
    </div>
  );
}
