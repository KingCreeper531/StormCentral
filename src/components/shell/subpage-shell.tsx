"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect } from "react";
import { qk, useForecast } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import type { AlertsResponse } from "@/lib/api/types";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { likelyRoom, makeRoom } from "@/lib/red-room";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { WeatherBackground } from "../background/weather-background";
import { Composer } from "../community/composer";
import { GUTTER, PAGE_PAD } from "./chrome";
import { CommandPalette } from "./command-palette";
import { Rail } from "./rail";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

const loadRedBar = () => import("./red-bar").then((m) => m.RedBar);
// Asked for before the page is drawn, but not in its first load: most days nobody has a red warning.
if (typeof window !== "undefined") void preloadPart(loadRedBar);

/** The place's red warning, on pages that say nothing of the weather overhead. */
function RedWarning() {
  const { Part, failed, retry } = usePart(loadRedBar);
  const qc = useQueryClient();
  // Coming from Daily or Radar the warning is known: the page is right in the very paint it comes in. The bar puts right what isn't.
  useLayoutEffect(() => {
    if (document.documentElement.style.getPropertyValue("--red-h")) return;
    const known = qc.getQueryData<AlertsResponse>(qk.localAlerts(useAppStore.getState().location));
    if (known?.alerts.some((a) => a.event === "Tornado Warning")) makeRoom(likelyRoom(window.innerWidth), true);
  }, [qc]);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(retry, 5000);
    return () => clearTimeout(timer);
  }, [failed, retry]);
  return Part ? <Part /> : null;
}

/** Chrome for secondary pages: same sky, rail, top bar and tab bar, with a narrower content column. */
export function SubpageShell({ children, width = "max-w-2xl" }: { children: React.ReactNode; width?: string }) {
  // Here too: /settings is where most synced settings change.
  useSettingsSync();
  const loc = useAppStore((s) => s.location);
  const f = useForecast().data;
  return (
    <>
      <WeatherBackground
        lat={loc.lat}
        lon={loc.lon}
        code={f?.current.code ?? null}
        cloudPct={f?.current.cloud ?? null}
        windMs={f?.current.windSpeed ?? null}
        windDirDeg={f?.current.windDir ?? null}
        precipMm={f?.current.precip ?? null}
      />
      <Rail />
      <TopBar />
      <RedWarning />
      <CommandPalette />
      {COMMUNITY_ENABLED && <Composer />}
      <main data-makes-room className={cn("relative mx-auto w-full", GUTTER, PAGE_PAD, width)}>{children}</main>
      <TabBar />
    </>
  );
}
