"use client";

import { useT } from "@/lib/i18n/use-t";
import type { PhotoLook } from "@/lib/radar/satellite-map";
import { useAppStore } from "@/store/app-store";
import { Segmented } from "../ui/segmented";

/** The satellite map's pictures in color or in black and white. */
export function PhotoChoice() {
  const t = useT();
  const photos = useAppStore((s) => s.radar.photos);
  const set = useAppStore((s) => s.setRadar);
  return (
    <Segmented<PhotoLook>
      ariaLabel={t("Satellite map")}
      size="sm"
      stretch
      value={photos}
      onChange={(v) => set({ photos: v })}
      options={[
        { value: "color", label: t("Color") },
        { value: "gray", label: t("Black and white") },
      ]}
    />
  );
}
