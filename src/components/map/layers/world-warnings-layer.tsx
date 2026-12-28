"use client";

import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldMap, worldPack } from "@/hooks/use-world-warnings";
import type { PolygonalGeometry } from "@/lib/geo";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { tellsText } from "@/lib/world/words";
import { WorldWarningItem } from "../../world/warning-item";
import { SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";
import { useViewFrom } from "./use-water-marks";
import { WaterCard } from "./water-card";
import { worldFeatures, WORLD_SRC, worldLayers } from "./world-warnings-style";

const NONE: ReadonlyMap<string, PolygonalGeometry> = new Map();
/** Farther out a whole country's shapes would be a few pixels. */
const FROM_ZOOM = 2.5;

/** Other countries' official warnings on the map. Nothing is loaded while only the US and Canada are in view. */
export function WorldWarningsLayer() {
  const t = useT();
  const { dark } = useMapContext();
  const now = useNow(60_000);
  const view = useViewFrom(FROM_ZOOM);
  const { data, dataUpdatedAt } = useWorldMap(!!view && (view.east > -50 || view.west < -170 || view.south < 23));
  const fresh = now - trueTime(dataUpdatedAt) <= TOO_OLD_MS;
  const sources = useMemo(() => {
    if (!data || !view || !fresh) return [];
    return data.sources.filter(({ box }) => box && box[0] <= view.east && box[2] >= view.west && box[1] <= view.north && box[3] >= view.south);
  }, [data, view, fresh]);
  const shapes = useQueries({
    queries: sources.flatMap((s) => (s.pack ? [worldPack(s.pack)] : [])),
    combine: (all) => all.map((q) => q.data ?? NONE),
  });
  const warnings = useMemo(() => sources.flatMap((s) => s.warnings).filter((w) => !w.ends || !isPast(Date.parse(w.ends), now)), [sources, now]);
  const features = useMemo(() => worldFeatures(warnings, new Map(shapes.flatMap((m) => [...m])), now, dark), [warnings, shapes, now, dark]);
  useGeoJsonLayers(WORLD_SRC, features, worldLayers, SLOTS.warnings);
  const [open, setOpen] = useState<readonly string[]>([]);
  useLayerClick(["world-fill"], (e) => {
    const ids = [...new Set((e.features ?? []).map((f) => String(f.properties.id)))];
    if (!ids.length) return false;
    setOpen(ids);
  });
  const shown = open.flatMap((id) => warnings.find((w) => w.id === id) ?? []).sort((a, b) => (b.level?.step ?? 0) - (a.level?.step ?? 0));
  if (!shown.length) return null;
  const of = (id: string) => sources.find((s) => s.id === id)!;
  const issuers = [...new Set(shown.map((w) => w.source))].map(of);
  return (
    // The tap that closes this card may have opened the next one.
    <WaterCard title={shown.length > 1 ? t("{n} warnings here", { n: shown.length }) : of(shown[0]!.source).issuer} onClose={() => setOpen((is) => (is === open ? [] : is))}>
      <div className="divide-y divide-line">
        {shown.map((w) => (
          <WorldWarningItem key={w.id} warning={w} source={of(w.source)} now={now} />
        ))}
      </div>
      {issuers.map((s) => (
        <p key={s.id}>{tellsText(s, now, t)}</p>
      ))}
    </WaterCard>
  );
}
