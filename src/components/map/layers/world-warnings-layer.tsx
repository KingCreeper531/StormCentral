"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useLasting } from "@/hooks/use-lasting";
import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldMap, worldPack } from "@/hooks/use-world-warnings";
import { nobodyWarns } from "@/lib/abroad-words";
import { SOURCES } from "@/lib/world/sources";
import type { PolygonalGeometry } from "@/lib/geo";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import { OLD_GERMANY } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { gravity } from "@/lib/world/order";
import { tellsText } from "@/lib/world/words";
import { PanelBoundary } from "../../ui/panel-boundary";
import { WorldWarningItem } from "../../world/warning-item";
import { mapAlive, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayerClick } from "./use-layer-click";
import { useViewFrom } from "./use-water-marks";
import { WaterCard } from "./water-card";
import { tapped } from "@/lib/tapped";
import { useMapStyleStore } from "@/store/map-style-store";
import { onDark, worldFeatures, WORLD_SLOT, WORLD_SRC, worldLayers } from "./world-warnings-style";

const NONE: ReadonlyMap<string, PolygonalGeometry> = new Map();
/** Farther out a whole country's shapes would be a few pixels. */
const FROM_ZOOM = 2.5;
const LATE_MS = 6_000;

const WARNED = SOURCES.filter((s) => s.compared).map((s) => s.within);
/**
 * Whether a view has a country in it whose warnings we have, by our own list: a new entry there is all it takes. By points
 * across the view, a tenth of it apart, that lie in no other country's hands than the US's and Canada's. Those that can't
 * be told yet (at the border, before the outline is here) are asked again the next minute.
 */
export function touchesWarned(v: { west: number; south: number; east: number; north: number }): boolean {
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 10; j++) {
      const lat = v.south + ((v.north - v.south) * i) / 10;
      // A map can be turned past the date line.
      const lon = ((((v.west + ((v.east - v.west) * j) / 10 + 180) % 360) + 360) % 360) - 180;
      if (WARNED.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n) && nobodyWarns({ lat, lon })) return true;
    }
  return false;
}

/** Whatever goes wrong with these, the map and the US's warnings on it stay. */
export const WorldWarningsLayer = () => (
  <PanelBoundary name="world-warnings" fallback={(again) => <Broken again={again} />}>
    <Layer />
  </PanelBoundary>
);

const AGAIN_MS = 60_000;
/** While it's broken Germany's come by the old way, and the key says that the others are missing. A new answer may do better. */
function Broken({ again }: { again: () => void }) {
  const client = useQueryClient();
  useEffect(() => {
    client.setQueryData(OLD_GERMANY, "broken");
    const timer = setTimeout(() => {
      // By a new answer: the kept one would only break it again, for as long as it's kept.
      void client.resetQueries({ queryKey: ["world", "map"] });
      again();
    }, AGAIN_MS);
    return () => {
      clearTimeout(timer);
      client.setQueryData(OLD_GERMANY, false);
    };
  }, [client, again]);
  return null;
}

/** Other countries' official warnings on the map. Nothing is loaded while only the US and Canada are in view. */
function Layer() {
  const t = useT();
  const { dark: darkMap, satellite, map } = useMapContext();
  const land = useMapStyleStore((s) => s.style.land);
  const dark = onDark({ satellite, land, dark: darkMap });
  const client = useQueryClient();
  const now = useNow(60_000);
  const view = useViewFrom(FROM_ZOOM);
  const abroad = useMemo(() => !!view && now > 0 && touchesWarned(view), [view, now]);
  const { data, dataUpdatedAt, isError } = useWorldMap(abroad);
  const fresh = now - trueTime(dataUpdatedAt) <= TOO_OLD_MS;
  const inView = useMemo(() => {
    if (!data || !view || !fresh) return [];
    return data.sources.filter(({ box }) => box && box[0] <= view.east && box[2] >= view.west && box[1] <= view.north && box[3] >= view.south);
  }, [data, view, fresh]);
  const shapes = useQueries({
    queries: inView.flatMap((s) => (s.pack ? [worldPack(s.pack)] : [])),
    combine: (all) => all.map((q) => q.data),
  });
  /** What can be drawn of each: its list and its shapes together. While the next ones are on their way, the last, but no longer than any list of ours counts: one of them may be cancelled since. */
  const [drawn, setDrawn] = useState<ReadonlyMap<string, { source: (typeof inView)[number]; shapes: ReadonlyMap<string, PolygonalGeometry>; at: number }>>(new Map());
  const packs = inView.filter((s) => s.pack);
  const came = inView.flatMap((source) => {
    const its = source.pack ? shapes[packs.indexOf(source)] : NONE;
    return its && (drawn.get(source.id)?.source !== source || drawn.get(source.id)?.shapes !== its) ? [[source.id, { source, shapes: its, at: now }] as const] : [];
  });
  if (came.length) setDrawn(new Map([...drawn, ...came]));
  const drawable = useMemo(
    () =>
      inView.flatMap((s) => {
        const last = drawn.get(s.id);
        return last && (last.source === s || now - last.at <= TOO_OLD_MS) ? [last] : [];
      }),
    [inView, drawn, now],
  );
  // Germany's by the old way (hooks/queries) while this one fails, or takes its time: with its shapes, or nothing of it is on the map.
  const germany = data?.sources.find((s) => s.id === "de")?.tells.is;
  const has = fresh && (germany === "whole" || germany === "partial") && (drawable.some((d) => d.source.id === "de") || !inView.some((s) => s.id === "de"));
  const late = useLasting(abroad && !has, LATE_MS);
  const old = !has && (late || (abroad && isError));
  useEffect(() => {
    client.setQueryData(OLD_GERMANY, old);
    return () => void client.setQueryData(OLD_GERMANY, false);
  }, [client, old]);
  const sources = useMemo(() => drawable.map((d) => d.source).filter((s) => !(old && s.id === "de")), [drawable, old]);
  const warnings = useMemo(() => sources.flatMap((s) => s.warnings).filter((w) => !w.ends || !isPast(Date.parse(w.ends), now)), [sources, now]);
  const features = useMemo(() => worldFeatures(warnings, new Map(drawable.flatMap((d) => [...d.shapes])), now, dark), [warnings, drawable, now, dark]);
  useGeoJsonLayers(WORLD_SRC, features, worldLayers, WORLD_SLOT);
  const [open, setOpen] = useState<readonly string[]>([]);
  useLayerClick(["world-fill", "world-dot"], (e) => {
    // Where one of the US's reaches over the border, that one opens, and no card lies over its outline. The country's own are on the place's page.
    if (map?.getLayer("warn-fill") && map.queryRenderedFeatures(e.point, { layers: ["warn-fill"] }).length) return false;
    const ids = [...new Set((e.features ?? []).map((f) => String(f.properties.id)))];
    if (!ids.length) return false;
    setOpen(ids);
  });
  // Where one of the US's is opened instead, its panel says that there's one of these too (radar/also-here).
  useEffect(() => {
    tapped.abroad = (at) => {
      if (!mapAlive(map) || !map.getLayer("world-fill")) return undefined;
      const ids = [...new Set(map.queryRenderedFeatures(map.project(at), { layers: ["world-fill", "world-dot"] }).map((f) => String(f.properties.id)))];
      const country = SOURCES.find((s) => ids[0]?.startsWith(`${s.id}:`))?.countries[0];
      return country ? { country, open: () => setOpen(ids) } : undefined;
    };
    return () => void (tapped.abroad = undefined);
  }, [map]);
  const shown = open.flatMap((id) => warnings.find((w) => w.id === id) ?? []).sort((a, b) => gravity(b) - gravity(a));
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
