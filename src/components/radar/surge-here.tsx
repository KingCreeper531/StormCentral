"use client";

import { useQuery } from "@tanstack/react-query";
import { useFormat } from "@/hooks/use-format";
import { useSurge } from "@/hooks/use-surge";
import type { PlaceZone } from "@/lib/clock";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { surgeCells } from "@/lib/surge/load";
import { reachOf } from "@/lib/surge/model";
import { surgeNear } from "@/lib/surge/near";
import { surgeWords } from "@/lib/surge/words";
import { issuedIn } from "@/lib/weather/view";

/** How high the sea may stand where somebody is, in words, while a storm surge watch or warning holds there. */
export function SurgeHere({ place: { lat, lon }, text, now, timeZone }: { place: LatLon; /** The warning's own words: they may name its storm. */ text: string; now: number; timeZone: PlaceZone }) {
  const t = useT();
  const { units } = useFormat();
  const { source, storms, at, loading, failed } = useSurge("auto");
  const reach = reachOf(storms, { lat, lon }, text);
  const near = useQuery({
    queryKey: ["surge-here", source?.id, lat, lon],
    queryFn: () => surgeNear({ lat, lon }, (tile) => surgeCells(source!, tile)),
    enabled: !!source && reach !== "none",
    retry: 1,
    staleTime: Infinity,
    refetchInterval: ({ state }) => state.status === "error" && 30_000,
  });
  const said = surgeWords({ loading, failed: failed || near.isError, reach, near: near.data ?? null }, t, units.height === "m");
  return (
    <div role="status" className="mt-2.5">
      <p className={said.height ? "text-base leading-6 font-semibold text-ink" : "text-sm leading-[1.375rem] font-medium text-ink"}>{said.text}</p>
      {said.more && <p className="mt-0.5 text-[0.8125rem] leading-[1.125rem] text-ink-2">{said.more}</p>}
      {at && near.data && reach !== "none" && <p className="mt-0.5 text-xs text-ink-3">{t("National Hurricane Center's forecast from {time}", { time: issuedIn(timeZone, at, now, t) })}</p>}
    </div>
  );
}
