"use client";

import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { useForecast } from "@/hooks/queries";
import { useBootBroadcast } from "@/hooks/use-boot-broadcast";
import { useNow } from "@/hooks/use-now";
import { useLayerLink, useSharedLayer } from "@/hooks/use-layer-link";
import { useMapStyleLink } from "@/hooks/use-map-style-link";
import { usePart } from "@/hooks/use-part";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { useUrlSync } from "@/hooks/use-url-sync";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { currentHourIndex } from "@/lib/weather/view";
import { MODES, type ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { WeatherBackground } from "../background/weather-background";
import { Composer } from "../community/composer";
import { OpeningHost } from "../opening/opening-host";
import { Skeleton } from "../ui/misc";
import { PartFailed } from "../ui/part-failed";
import { AlertBanner } from "./alert-banner";
import { AppUpdateNotice } from "./app-update-notice";
import { OpenInApp } from "./open-in-app";
import { ProOffNotice } from "./pro-off-notice";
import { GUTTER, PAGE_PAD } from "./chrome";
import { CommandPalette } from "./command-palette";
import { loadOpeningCode, MODE_CODE, useEarlyStorms, useModesAhead } from "./mode-parts";
import { PlaceHeader } from "./place-header";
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

/** Map-first modes load into the full area between the bars. It says so only when it takes long: usually the map is there in a moment. */
function MapLoading() {
  const t = useT();
  return (
    <div className="absolute inset-0 grid place-items-center bg-[var(--map-ground,var(--color-canvas))]">
      <p className="label rounded-md bg-surface-2 px-2.5 py-1.5 animate-[air-in_0.3s_1.5s_both]">{t("Loading map")}</p>
    </div>
  );
}

const LOADING: Record<ModeId, React.ComponentType> = {
  daily: MODES.daily.fullWidth ? FullLoading : ModeLoading,
  severe: MapLoading,
  drone: ModeLoading,
  angler: ModeLoading,
  air: ModeLoading,
  professional: MapLoading,
};

if (typeof window !== "undefined") loadOpeningCode();

/** A mode, once its code is here. When it can't be fetched the menu stays, and the place and its warnings take the mode's place. */
function Mode({ id }: { id: ModeId }) {
  const t = useT();
  const { Part, failed, retry } = usePart(MODE_CODE[id]);
  const Loading = LOADING[id];
  const tried = useRef(false);
  if (Part) return <Part />;
  if (!failed) return <Loading />;
  const def = MODES[id];
  const again = () => {
    // Twice, with a connection: the app was updated since and this version's files are gone.
    if (tried.current && navigator.onLine) return window.location.reload();
    tried.current = true;
    retry();
  };
  return (
    <div className={cn(def.immersiveMap && "absolute inset-0 overflow-y-auto bg-page")}>
      {def.ownPlaceHeader && <PlaceHeader className="border-b border-line" />}
      {(def.immersiveMap || def.drawsOwnAlerts) && (
        <div className={cn("pt-4 empty:hidden", GUTTER)}>
          <AlertBanner />
        </div>
      )}
      <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t(def.label) })} onRetry={again} className="min-h-64" />
    </div>
  );
}

const loadLayerLink = () => import("./layer-link-notice").then((m) => m.default);

/** Says what a link to a radar layer needs when it can't just open. Nothing of it loads before there is one. */
function LayerLink() {
  const wanted = useSharedLayer((s) => !!s.layer);
  const { Part } = usePart(loadLayerLink, wanted);
  return wanted && Part ? <Part /> : null;
}

export function AppShell() {
  // First: a layer's link is behind the #, which the next one doesn't keep.
  useLayerLink();
  useUrlSync();
  useMapStyleLink();
  useSettingsSync();
  useBootBroadcast();
  const hydrated = useAppStore((s) => s.hydrated);
  // What the head's script showed of the opening (lib/opening-boot) gives way in the same paint as the real thing comes.
  useLayoutEffect(() => {
    if (hydrated) delete document.documentElement.dataset.opening;
  }, [hydrated]);
  const storeMode = useAppStore((s) => s.mode);
  const professional = useAppStore((s) => s.professional);
  // A link (?mode=professional) or old state can't open the Pro workspace while Professional mode is off.
  const mode = storeMode === "professional" && !professional ? "severe" : storeMode;
  useEarlyStorms();
  useModesAhead(mode, hydrated);
  const location = useAppStore((s) => s.location);
  const forecast = useForecast();
  const now = useNow(60_000);
  const def = MODES[mode];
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
      <LayerLink />
      <ProOffNotice />
      {/* The warning sheets any page opens, and the words for screen readers. It loads the place's warnings on every page. */}
      <OpeningHost />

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
            <AlertBanner />
          </div>
        )}
        {/* From the server's page to the real one nothing fades: it's the same screen. */}
        <AnimatePresence key={hydrated ? "app" : "start"} mode="popLayout" initial={false}>
          <motion.div
            key={mode}
            className={immersive ? "absolute inset-0" : undefined}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {hydrated ? <Mode id={mode} /> : immersive ? <MapLoading /> : full ? <FullLoading /> : <ModeLoading />}
          </motion.div>
        </AnimatePresence>
      </main>

      <TabBar />
    </>
  );
}
