"use client";

import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import type { SnowRange } from "@/lib/snow";

/** "2 to 10 in of snow", or "Up to 4 in of snow" when it may be next to nothing. */
export function useSnowText() {
  const t = useT();
  const fmt = useFormat();
  return ({ from, to }: SnowRange) => {
    const s = fmt.snow(from, to);
    return s.from ? t("{from} to {to} of snow", { from: s.from, to: s.to }) : t("Up to {to} of snow", { to: s.to });
  };
}
