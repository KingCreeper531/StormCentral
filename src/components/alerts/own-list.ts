"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { askLocalAlerts } from "@/hooks/queries";
import { useNow } from "@/hooks/use-now";
import { nobodyWarns } from "@/lib/abroad-words";
import { placeAlerts } from "@/lib/alerting/canada-check";
import type { MyPlace } from "@/lib/alerting/my-place";
import type { AlertsResponse } from "@/lib/api/types";
import { warnedByCanada } from "@/lib/canada";
import { canadaLangOf } from "@/lib/canada-details";
import { trueNow } from "@/lib/feeds/true-time";
import { deviceLangs } from "@/lib/i18n/lang";
import { isSameSpot } from "@/lib/same-spot";
import { newest, OLD_MS } from "@/lib/warnings-age";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

const EVERY_MS = 60_000;

/** One's own town, while warnings are on for it and another town is on the screen. */
export function useOwnElsewhere(): MyPlace | undefined {
  const home = useMyPlaceStore((s) => s.home);
  const on = useAlertsStore((s) => s.hydrated && s.settings.enabled && s.settings.watchCurrent);
  const shown = useAppStore((s) => s.location);
  return on && home && !isSameSpot(home, shown) ? home : undefined;
}

/**
 * The list of one's own town, from whoever warns there, every minute. All parts share the one question, and a new warning
 * in its answer starts a round of the notifications (hooks/new-alerts): a round of its own would get the same answer, up to
 * a minute old, and the next comes two minutes on. `failed`: nobody has answered for a while. `uncovered`: the
 * weather service has, that it doesn't warn there, as somewhere off a coast; that won't pass.
 */
export function useOwnList(own: MyPlace | undefined): { data?: AlertsResponse; failed: boolean; uncovered: boolean } {
  const client = useQueryClient();
  const now = useNow(30_000);
  const key = ["own-warning", own?.lat, own?.lon];
  const { data, errorUpdatedAt, dataUpdatedAt } = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const at = own!;
      if (!warnedByCanada(at, null)) return askLocalAlerts(client, at, { signal, late: (d) => client.setQueryData(key, d) });
      // As the notifications ask (lib/alerting/asks).
      const answer = await placeAlerts(`lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}`, at, canadaLangOf(useAlertsStore.getState().settings.canadaLang, deviceLangs()), trueNow);
      return newest(answer, client.getQueryState<AlertsResponse>(key), Date.now());
    },
    enabled: !!own && !nobodyWarns(own),
    refetchInterval: EVERY_MS,
    staleTime: EVERY_MS,
  });
  // Not by its error: without any answer yet, each new try takes that away for as long as it lasts.
  return { data, failed: errorUpdatedAt > dataUpdatedAt && now - dataUpdatedAt > OLD_MS, uncovered: data?.covered === false };
}
