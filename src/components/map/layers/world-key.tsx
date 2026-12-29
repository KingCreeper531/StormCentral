"use client";

import { useNow } from "@/hooks/use-now";
import { useQueries, useQuery } from "@tanstack/react-query";
import { hazardsOf, OLD_GERMANY } from "@/hooks/queries";
import { TOO_OLD_MS, useWorldMap, worldPack } from "@/hooks/use-world-warnings";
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
  const old = useQuery({ queryKey: OLD_GERMANY, enabled: false }).data;
  const dwd = useQuery({ ...hazardsOf("dwd"), enabled: false }).data;
  /** Germany's are drawn by the old way meanwhile: then its shapes aren't missed. */
  const stoodIn = (id: string) => id === "de" && !!old && !!dwd && !dwd.failed.includes("dwd");
  const near = (data?.sources ?? []).filter((s) => {
    const [w, south, e, n] = sourceOf(s.id)?.within ?? [180, 90, -180, -90];
    return !!bbox && w <= bbox.east && e >= bbox.west && south <= bbox.north && n >= bbox.south;
  });
  // The map has asked for these already: the same answers. (While one is asked for anew it is no error; that it failed still counts.)
  const packed = near.filter((s) => s.pack);
  const undrawn = useQueries({ queries: packed.map((s) => ({ ...worldPack(s.pack!), enabled: abroad })), combine: (all) => all.map((q) => q.errorUpdateCount > 0 && !q.data) });
  if (!abroad) return null;
  const names = new Intl.DisplayNames([t.locale], { type: "region" });
  const none = old === "broken" || (data ? data.off || now - trueTime(dataUpdatedAt) > TOO_OLD_MS : isError);
  const lines = none
    ? [t("We can't get other countries' warnings right now. That doesn't mean there are none.")]
    : near.flatMap((s) => {
        const says = undrawn[packed.indexOf(s)] && !stoodIn(s.id) ? t("its warnings can't be shown on the map right now") : shortTells(s, now, t);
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
