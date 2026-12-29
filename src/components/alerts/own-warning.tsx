"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { askLocalAlerts } from "@/hooks/queries";
import { useNow } from "@/hooks/use-now";
import { nobodyWarns } from "@/lib/abroad-words";
import { alertMatchesLevel } from "@/lib/alerting/engine";
import type { MyPlace } from "@/lib/alerting/my-place";
import { isOver } from "@/lib/alerting/told";
import { trueNow } from "@/lib/feeds/true-time";
import { WARNING_LINE } from "@/lib/first-visit";
import { alertName } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { untilText } from "@/lib/opening";
import { zoneOfAlerts } from "@/lib/place-zone";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";

const EVERY_MS = 60_000;

/** One's own town has a warning while another one is on the screen, whose page may be a calm one: which, and the way there. */
export function OwnWarning({ own, className }: { own: MyPlace; className: string }) {
  const t = useT();
  const client = useQueryClient();
  useNow(30_000);
  const { data } = useQuery({
    queryKey: ["own-warning", own.lat, own.lon],
    queryFn: ({ signal }) => askLocalAlerts(client, own, { signal, late: (d) => client.setQueryData(["own-warning", own.lat, own.lon], d) }),
    enabled: !nobodyWarns(own),
    refetchInterval: EVERY_MS,
    staleTime: EVERY_MS,
  });
  const now = trueNow();
  const worst = (data?.alerts ?? []).filter((a) => alertMatchesLevel(a, "warnings") && !isOver(a, now)).sort((a, b) => b.rank - a.rank)[0];
  if (!worst) return null;
  const name = own.name === NAMELESS ? t("My location") : own.name;
  return (
    <section {...WARNING_LINE} aria-label={t("Warning for your own town")} data-own-warning className={cn("flex items-start gap-2.5", className)}>
      <TriangleAlert className="mt-2 size-[1.3125rem] shrink-0 @max-[14rem]:hidden" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <p role="status" className="min-w-0 flex-1 basis-[min(11rem,100%)] break-words">
          <b className="block font-semibold">{t("{warning} for {place}, your town", { warning: alertName(t.lang, worst), place: name })}</b>
          <span className="text-ink-2">{untilText(worst, { t, now, timeZone: zoneOfAlerts([worst], own) })}</span>
        </p>
        <Button
          size="sm"
          className="h-auto min-h-8 max-w-full py-1 text-left whitespace-normal pointer-coarse:min-h-11"
          onClick={() => {
            useAppStore.getState().setLocation({ name: own.name, lat: own.lat, lon: own.lon, country: own.country, source: own.source === "gps" ? "gps" : "search" });
            window.scrollTo({ top: 0 });
          }}
        >
          {t("Show {place}", { place: name })}
        </Button>
      </div>
    </section>
  );
}
