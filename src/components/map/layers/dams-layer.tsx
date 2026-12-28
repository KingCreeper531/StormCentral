"use client";

import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import { distanceToGeometryKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { touches } from "@/lib/water-marks/crossings";
import { damName, DAMS_ZOOM, damsToMark, damTalk, type DamWarning, loadDams } from "@/lib/water-marks/dams";
import { useViewFrom, useWaterList, useWaterMarks } from "./use-water-marks";
import { WaterCard } from "./water-card";

/** Texts asked for at a time, the nearest to the middle first: the map's river flood warnings come without theirs. */
const AT_ONCE = 8;

/** A dam that a flood warning in view, or an order of the local authorities (`alerts`), names as in trouble. No other dam: a mark beside the wrong one sends people the wrong way. */
export function DamsLayer({ alerts }: { alerts: readonly WeatherAlert[] }) {
  const t = useT();
  const view = useViewFrom(DAMS_ZOOM);
  const here = useMemo(() => {
    if (!view) return [];
    const middle = { lat: (view.south + view.north) / 2, lon: (view.west + view.east) / 2 };
    const km = new Map(alerts.filter((a) => !a.event.endsWith("Watch") && touches(a, view)).map((a) => [a, distanceToGeometryKm(a.geometry!, middle)]));
    return [...km.keys()].sort((a, b) => km.get(a)! - km.get(b)!);
  }, [alerts, view]);
  const without = here.filter((a) => a.lean && a.source === "nws");
  const [some, setSome] = useState(AT_ONCE);
  const { texts, waiting } = useQueries({
    queries: without.slice(0, some).map((a) => ({
      // The same answer as for the warning's own details (hooks/later-queries).
      queryKey: ["alertText", a.id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => getJson<AlertTextResponse>(`/api/alerts?id=${encodeURIComponent(a.id)}`, { signal }),
      staleTime: 5 * 60_000,
      retry: 1,
      refetchInterval: ({ state }: { state: { status: string } }) => state.status === "error" && 60_000,
    })),
    combine: (all) => ({ texts: JSON.stringify(all.map((q) => (q.data?.replaced ? "" : (q.data?.alert?.description ?? "")))), waiting: all.some((q) => q.isPending) }),
  });
  if (!waiting && some < without.length) setSome(some + AT_ONCE);
  const warnings = useMemo<DamWarning[]>(() => {
    const late = JSON.parse(texts) as string[];
    const of = new Map(without.map((a, i) => [a.id, late[i]]));
    return here.map((a) => ({ geometry: a.geometry, text: `${a.headline ?? ""}\n\n${of.get(a.id) || a.description || ""}` })).filter((w) => damTalk(w.text));
    // `without` follows from `here`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, texts]);
  const { list } = useWaterList(warnings.length > 0 ? loadDams : null);
  const shown = useMemo(() => (list && view ? damsToMark(list, warnings, view) : []), [list, view, warnings]);
  const [d, close] = useWaterMarks("dam", DAMS_ZOOM, shown);
  if (!d) return null;
  return (
    <WaterCard title={damName(d, t)} onClose={close}>
      <p className="text-ink">{t("The warning here names this dam. Read the warning.")}</p>
      <p>{t("If this dam failed, people below it would likely die. That is true of it at any time.")}</p>
      <p className="text-xs">
        <a href="https://source.coop/seerai/hifld" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          {t("National Inventory of Dams, US Army Corps of Engineers, 2025")}
        </a>
        {", "}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          {t("copy by SeerAI, Inc., CC BY 4.0")}
        </a>
        {", "}
        {t("shortened to dams whose failure would cost lives, names changed")}
      </p>
    </WaterCard>
  );
}
