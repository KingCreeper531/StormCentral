"use client";

import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useForecast, useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import { useBootBroadcast } from "@/hooks/use-boot-broadcast";
import { useNow } from "@/hooks/use-now";
import { useMapStyleLink } from "@/hooks/use-map-style-link";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { useUrlSync } from "@/hooks/use-url-sync";
import { alertsUnknown } from "@/lib/alerts";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { currentHourIndex } from "@/lib/weather/view";
import { MODES, type ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { WeatherBackground } from "../background/weather-background";
import { Composer } from "../community/composer";
import { Skeleton } from "../ui/misc";
import { AlertBanner, AlertsUnknownNote } from "./alert-banner";
import { AppUpdateNotice } from "./app-update-notice";
import { OpenInApp } from "./open-in-app";
import { GUTTER, PAGE_PAD } from "./chrome";
import { CommandPalette } from "./command-palette";
import { Rail } from "./rail";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

const ModeLoading = () => (
  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
    <Skeleton className="h-64 md:col-span-2" />
    <Skeleton className="h-64" />
    <Skeleton className="h-40 md:col-span-3" />
  </div>
);

/** A full-width mode has no page padding of its own yet while it loads. */
const FullLoading = () => (
  <div className={cn("py-4 sm:py-6", GUTTER)}>
    <ModeLoading />
  </div>
);

/** Map-first modes load into the full area between the bars. */
function MapLoading() {
  const t = useT();
  return (
    <div className="absolute inset-0 grid place-items-center bg-canvas">
      <p className="label">{t("Loading map")}</p>
    </div>
  );
}

// Each mode is its own chunk: the map-heavy modes never load for a user who only reads the daily view.
const MODE_COMPONENTS: Record<ModeId, React.ComponentType> = {
  daily: dynamic(() => import("../modes/daily-mode").then((m) => m.DailyMode), { loading: MODES.daily.fullWidth ? FullLoading : ModeLoading }),
  severe: dynamic(() => import("../modes/severe-mode").then((m) => m.SevereMode), { ssr: false, loading: MapLoading }),
  drone: dynamic(() => import("../modes/drone-mode").then((m) => m.DroneMode), { loading: ModeLoading }),
  angler: dynamic(() => import("../modes/angler-mode").then((m) => m.AnglerMode), { loading: ModeLoading }),
  air: dynamic(() => import("../modes/air-mode").then((m) => m.AirMode), { ssr: false, loading: ModeLoading }),
  professional: dynamic(() => import("../pro/professional-workspace").then((m) => m.ProfessionalWorkspace), { ssr: false, loading: MapLoading }),
};

export function AppShell() {
  useUrlSync();
  useMapStyleLink();
  useSettingsSync();
  useBootBroadcast();
  const hydrated = useAppStore((s) => s.hydrated);
  const storeMode = useAppStore((s) => s.mode);
  const professional = useAppStore((s) => s.professional);
  // A link (?mode=professional) or old state can't open the Pro workspace while Professional mode is off.
  const mode = storeMode === "professional" && !professional ? "severe" : storeMode;
  const location = useAppStore((s) => s.location);
  const forecast = useForecast();
  const localAlerts = useLocalAlerts();
  const nationalAlerts = useNationalAlerts();
  const now = useNow(60_000);
  const def = MODES[mode];
  const Mode = MODE_COMPONENTS[mode];
  const immersive = def.immersiveMap;
  const full = !immersive && !!def.fullWidth;

  const f = forecast.data;
  const i = f ? currentHourIndex(f, now) : 0;

  return (
    <>
      <WeatherBackground
        lat={location.lat}
        lon={location.lon}
        code={f?.current.code ?? null}
        cloudPct={f?.current.cloud ?? null}
        windMs={f?.current.windSpeed ?? null}
        windDirDeg={f?.current.windDir ?? null}
        precipMm={f?.hourly.precip[i] ?? f?.current.precip ?? null}
        hidden={immersive}
      />
      <Rail />
      <TopBar ownPlace={def.ownPlaceHeader} line={!full} />
      <CommandPalette />
      {COMMUNITY_ENABLED && <Composer />}
      <AppUpdateNotice />
      <OpenInApp />

      <main
        className={
          immersive
            ? // The map fills exactly the space the rail, the top bar and the phone tab bar leave.
              "fixed top-[var(--topbar-h)] right-0 bottom-[var(--tabbar-h)] left-[var(--rail-w)]"
            : full
              ? // The mode lays out everything right of the rail itself, edge to edge.
                "relative w-full pt-[var(--topbar-h)] pb-[var(--tabbar-h)]"
              : cn("relative mx-auto w-full max-w-[1600px]", GUTTER, PAGE_PAD)
        }
      >
        {!immersive && !def.drawsOwnAlerts && (
          // `empty:hidden` drops the gap when there's no alert.
          <div className={cn("mb-4 space-y-2 empty:hidden", full && cn("pt-4", GUTTER))}>
            <AlertBanner
              local={localAlerts.data?.alerts ?? []}
              national={nationalAlerts.data?.alerts ?? []}
              now={now}
              timeZone={f?.timezone}
            />
            {alertsUnknown(localAlerts, now) && <AlertsUnknownNote />}
          </div>
        )}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={mode}
            className={immersive ? "absolute inset-0" : undefined}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {hydrated ? <Mode /> : immersive ? <MapLoading /> : full ? <FullLoading /> : <ModeLoading />}
          </motion.div>
        </AnimatePresence>
      </main>

      <TabBar />
    </>
  );
}
