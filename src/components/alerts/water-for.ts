/** For somebody's own rule about the bite alone: its code comes when there is one. */
import type { QueryClient } from "@tanstack/react-query";
import { riversQuery } from "@/hooks/queries";
import { waterTempsQuery } from "@/hooks/water-queries";
import { trueNow } from "@/lib/feeds/true-time";
import { measuredFrom } from "@/lib/measured-from";
import { waterHere } from "@/lib/water-here";
import { useAppStore } from "@/store/app-store";

/** The checks run every 30 minutes, and USGS answers our whole server only 50 times an hour: what the page or the check before has is new enough. */
const WATER_FRESH_MS = 25 * 60_000;
/** What the Angler page would say of the water at a place, from the same answers. */
export async function waterFor(qc: QueryClient, place: { lat: number; lon: number; name: string }) {
  const { radiusKm, riverGauges } = useAppStore.getState();
  const [temps, rivers] = await Promise.allSettled([
    qc.fetchQuery({ ...waterTempsQuery(place), staleTime: WATER_FRESH_MS }),
    qc.fetchQuery({ ...riversQuery(place, radiusKm), staleTime: WATER_FRESH_MS }),
  ]);
  const { water, flowChange24h } = waterHere({
    place,
    temps: temps.status === "fulfilled" ? temps.value : undefined,
    sites: rivers.status === "fulfilled" ? measuredFrom(rivers.value.sites, place) : [],
    picks: riverGauges,
    now: trueNow(),
  });
  return { tempC: water?.tempC ?? null, flowChange24h };
}
