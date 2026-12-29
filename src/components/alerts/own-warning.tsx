"use client";

import { TriangleAlert } from "lucide-react";
import { useLayoutEffect } from "react";
import { create } from "zustand";
import { useNow } from "@/hooks/use-now";
import { alertMatchesLevel } from "@/lib/alerting/engine";
import type { MyPlace } from "@/lib/alerting/my-place";
import { isOver } from "@/lib/alerting/told";
import type { WeatherAlert } from "@/lib/api/types";
import { trueNow } from "@/lib/feeds/true-time";
import { WARNING_LINE } from "@/lib/first-visit";
import { alertName } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { untilText } from "@/lib/opening";
import { zoneOfAlerts } from "@/lib/place-zone";
import { cn } from "@/lib/utils";
import { slabLevel, urgency } from "@/lib/warning-advice";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { useOwnElsewhere, useOwnList } from "./own-list";

/** It stands over the storm that leads the page, so not again further down. */
const useOnTop = create(() => ({ on: false }));

/** One's own town has a warning while another one is on the screen, whose page may be a calm one: which, and the way there. */
export function OwnWarning({ own, className }: { own: MyPlace; className: string }) {
  const worst = useWorst(own);
  const onTop = useOnTop((s) => s.on);
  return worst && !onTop && <Line own={own} worst={worst} className={className} />;
}

/** A warning to act on for one's own town, with what leads the page of a town that's only looked at: over the estimate of a storm, or `under` an official warning. Any other stays further down. */
export function OwnWarningFirst({ under }: { under: boolean }) {
  const own = useOwnElsewhere();
  const worst = useWorst(own);
  const first = !!worst && slabLevel(worst) != null;
  useLayoutEffect(() => {
    useOnTop.setState({ on: first });
    return () => useOnTop.setState({ on: false });
  }, [first]);
  return own && first && <Line own={own} worst={worst} className={cn(OWN_LINE, under ? "border-t" : "border-b", "on-frame px-4 md:px-6")} />;
}
export const OWN_LINE = "@container border-line py-2.5 text-[0.90625rem] leading-[1.1875rem]";

function useWorst(own: MyPlace | undefined): WeatherAlert | undefined {
  useNow(30_000);
  const { data } = useOwnList(own);
  const now = trueNow();
  return (data?.alerts ?? []).filter((a) => alertMatchesLevel(a, "warnings") && !isOver(a, now)).sort((a, b) => urgency(b) - urgency(a))[0];
}

function Line({ own, worst, className }: { own: MyPlace; worst: WeatherAlert; className: string }) {
  const t = useT();
  const now = trueNow();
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
