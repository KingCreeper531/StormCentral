"use client";

import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import { type BBox, geometryContains } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { damName, DAMS_ZOOM, damsToMark, type DamWarning, loadDams, speaksOfDam } from "@/lib/water-marks/dams";
import { useViewFrom, useWaterList, useWaterMarks } from "./use-water-marks";
import { WaterCard } from "./water-card";

/** Texts asked for at a time: the map's river flood warnings come without theirs. */
const MOST_TEXTS = 8;

function touches(a: WeatherAlert, view: BBox): boolean {
  const g = a.geometry;
  if (!g) return false;
  const rings = g.type === "Polygon" ? [g.coordinates[0]!] : g.coordinates.map((p) => p[0]!);
  // A corner in view, or the view inside the area.
  return rings.some((r) => r.some(([lon, lat]) => lon! >= view.west && lon! <= view.east && lat! >= view.south && lat! <= view.north)) || geometryContains(g, { lat: (view.south + view.north) / 2, lon: (view.west + view.east) / 2 });
}

/** Dams whose failure would cost lives, only while a flood warning in view speaks of a dam (`floods`: the open flood warnings and watches). */
export function DamsLayer({ floods }: { floods: readonly WeatherAlert[] }) {
  const t = useT();
  const view = useViewFrom(DAMS_ZOOM);
  const here = useMemo(() => (view ? floods.filter((a) => a.event.endsWith("Warning") && touches(a, view)) : []), [floods, view]);
  const without = here.filter((a) => a.lean && a.source === "nws").slice(0, MOST_TEXTS);
  const texts = useQueries({
    queries: without.map((a) => ({
      // The same answer as for the warning's own details (hooks/later-queries).
      queryKey: ["alertText", a.id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => getJson<AlertTextResponse>(`/api/alerts?id=${encodeURIComponent(a.id)}`, { signal }),
      staleTime: 5 * 60_000,
      retry: 1,
      refetchInterval: ({ state }: { state: { status: string } }) => state.status === "error" && 60_000,
    })),
    combine: (all) => JSON.stringify(all.map((q) => (q.data?.replaced ? "" : (q.data?.alert?.description ?? "")))),
  });
  const warnings = useMemo<DamWarning[]>(() => {
    const late = new Map(without.map((a, i) => [a.id, (JSON.parse(texts) as string[])[i]]));
    return here.map((a) => ({ geometry: a.geometry, text: `${a.headline ?? ""}\n\n${late.get(a.id) || a.description || ""}` })).filter((w) => speaksOfDam(w.text));
    // `without` follows from `here`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, texts]);
  const all = useWaterList(loadDams, warnings.length > 0);
  const shown = useMemo(() => (all && view ? damsToMark(all, warnings, view) : []), [all, view, warnings]);
  const [d, close] = useWaterMarks("dam", DAMS_ZOOM, shown);
  if (!d) return null;
  return (
    <WaterCard title={damName(d, t)} onClose={close}>
      <p>{t("If this dam failed, people below it would likely die. That is true of it at any time.")}</p>
      <p className="text-ink">{d.named ? t("The warning here names this dam. Read the warning.") : t("The warning here speaks of a dam. That may be another one, also one without a mark. Read the warning.")}</p>
      <p className="text-xs">
        {t("National Inventory of Dams, US Army Corps of Engineers, 2025")}
        {", "}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          {t("copy by SeerAI, Inc., CC BY 4.0, names shortened")}
        </a>
      </p>
    </WaterCard>
  );
}
