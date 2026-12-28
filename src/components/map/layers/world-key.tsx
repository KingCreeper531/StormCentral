"use client";

import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldMap } from "@/hooks/use-world-warnings";
import { trueTime } from "@/lib/feeds/true-time";
import type { BBox } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { sourceOf } from "@/lib/world/sources";
import { shortTells } from "@/lib/world/words";
import { touchesWarned } from "./world-warnings-layer";

/** In the map's key: whose warnings in view are old, or missing. A map without them looks the same as one of a quiet day. */
export function WorldKey({ bbox }: { bbox: BBox | null }) {
  const t = useT();
  const now = useNow(60_000);
  const abroad = !!bbox && now > 0 && touchesWarned(bbox);
  const { data, dataUpdatedAt, isError } = useWorldMap(abroad);
  if (!abroad) return null;
  const names = new Intl.DisplayNames([t.locale], { type: "region" });
  const none = data ? data.off || now - trueTime(dataUpdatedAt) > TOO_OLD_MS : isError;
  const lines = none
    ? [t("We can't get other countries' warnings right now. That doesn't mean there are none.")]
    : (data?.sources ?? []).flatMap((s) => {
        const [w, south, e, n] = sourceOf(s.id)?.within ?? [180, 90, -180, -90];
        const says = w <= bbox.east && e >= bbox.west && south <= bbox.north && n >= bbox.south ? shortTells(s, now, t) : null;
        return says ? [`${s.countries.map((c) => names.of(c) ?? c).join(", ")}: ${says}`] : [];
      });
  if (!lines.length) return null;
  return (
    <div className="border-t border-line pt-3">
      <h4 className="mb-1 font-semibold text-ink">{t("Warnings of other countries")}</h4>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}
