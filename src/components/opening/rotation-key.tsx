"use client";

import { useT } from "@/lib/i18n/use-t";
import type { StormMark } from "@/lib/map-marks";
import { TVS_KEY } from "@/lib/tvs-shape";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { TvsIcon } from "../map/layers/mark-icons";

/** Whether a map on this page draws the storms' marks. `keyed`: it does, and it has a key of its own for them. */
export type Mapped = boolean | "keyed";

const KINDS = ["TVS", "ETVS"] as const;

/** Under our estimate, for a map without a key: what the triangles on it are. Nothing without one. */
export function RotationKey({ marks, mapped, className }: { marks: readonly Pick<StormMark, "tvs">[]; mapped: Mapped; className?: string }) {
  const t = useT();
  const shown = useAppStore((s) => s.radar.showTvs);
  if (!shown || mapped !== true) return null;
  return KINDS.filter((k) => marks.some((m) => m.tvs === k)).map((k) => (
    <p key={k} className={cn("flex items-center", className)}>
      <TvsIcon kind={k} size={20} className="shrink-0" />
      <span>{t(TVS_KEY[k])}.</span>
    </p>
  ));
}
