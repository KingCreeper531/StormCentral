"use client";

import { memo, useDeferredValue, useEffect, useLayoutEffect, useRef } from "react";
import { useForecast } from "@/hooks/queries";
import { useBootBroadcast } from "@/hooks/use-boot-broadcast";
import { useNow } from "@/hooks/use-now";
import { PageMode } from "@/hooks/poll-as";
import { useLayerLink, useSharedLayer } from "@/hooks/use-layer-link";
import { useMapStyleLink } from "@/hooks/use-map-style-link";
import { preloadPart, usePart } from "@/hooks/use-part";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { useUrlSync } from "@/hooks/use-url-sync";
import { askForPlace, linkedPlace } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED, PUSH_OFFERED } from "@/lib/platform";
import { askAgain, untilThere } from "@/lib/until-there";
import { cn } from "@/lib/utils";
import { currentHourIndex } from "@/lib/weather/view";
import { MODES, type ModeId } from "@/modes/registry";
import { APP_STORE_KEY, DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { savedIn } from "@/store/late-store";
import { WeatherBackground } from "../background/weather-background";
import { Composer } from "../community/composer";
import { useRest } from "@/hooks/use-soon";
import { OpeningHost } from "../opening/opening-host";
import { PartFailed } from "../ui/part-failed";
import { SwapFade } from "../ui/swap-fade";
import { AlertBanner } from "./alert-banner";
import { AppUpdateNotice } from "./app-update-notice";
import { GUTTER, PAGE_PAD } from "./chrome";
import { CommandPalette } from "./command-palette";
import { MapLoading, RadarLoading } from "./map-loading";
import { loadOpeningCode, MODE_CODE, useEarlyStorms } from "./mode-parts";
import { NamesWhenMissing } from "./names-when-missing";
import { ModeLoading, PageLoading } from "./page-loading";
import { PlaceHeader } from "./place-header";
import { Rail } from "./rail";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";
import { useShownMode } from "./use-shown-mode";

/** A full-width mode has no page padding of its own yet while it loads. */
const FullLoading = () => (
  <div className={cn("py-4 sm:py-6", GUTTER)}>
    <ModeLoading />
  </div>
);

const LOADING: Record<ModeId, React.ComponentType> = {
  daily: MODES.daily.fullWidth ? FullLoading : ModeLoading,
  severe: MapLoading,
  drone: PageLoading,
  angler: PageLoading,
  air: PageLoading,
  professional: MapLoading,
};

if (typeof window !== "undefined") loadOpeningCode();

/**
 * A mode, once its code is here. When it can't be fetched the menu stays, and the place and its warnings take the mode's
 * place. What changes around it (the forecast behind the page, the next mode pressed) doesn't draw it again.
 */
const Mode = memo(function Mode({ id }: { id: ModeId }) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(MODE_CODE[id]);
  const Loading = LOADING[id];
  const tried = useRef(false);
  // By itself too, once our server answers again.
  useEffect(() => {
    if (failed && !gone) return askAgain(retry);
  }, [failed, gone, retry]);
  if (Part) return <Part />;
  if (!failed && id === "severe") return <RadarLoading />;
  const def = MODES[id];
  const warnings = (def.immersiveMap || def.drawsOwnAlerts) && (
    <div className={cn("pt-4 empty:hidden", GUTTER)}>
      <AlertBanner />
    </div>
  );
  // On a slow line Daily's own code comes seconds after its warning.
  if (!failed)
    return (
      <>
        {warnings}
        <Loading />
      </>
    );
  const again = () => {
    // Twice, with a connection: the app was updated since and this version's files are gone.
    if (tried.current && navigator.onLine) return window.location.reload();
    tried.current = true;
    retry();
  };
  return (
    <div className={cn(def.immersiveMap && "absolute inset-0 overflow-y-auto bg-page")}>
      {def.ownPlaceHeader && <PlaceHeader className="border-b border-line" />}
      {warnings}
      <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t(def.label) })} gone={gone} onRetry={again} className="min-h-64" />
    </div>
  );
});

/** A mode, or its loading screen until the saved settings are read. */
function View({ id, ready }: { id: ModeId; ready: boolean }) {
  const Loading = LOADING[id];
  if (!ready) return <Loading />;
  return (
    <PageMode value={id}>
      <Mode id={id} />
    </PageMode>
  );
}

const loadLayerLink = () => import("./layer-link-notice").then((m) => m.default);

/** Says what a link to a radar layer needs when it can't just open. Nothing of it loads before there is one. */
function LayerLink() {
  const wanted = useSharedLayer((s) => !!s.layer);
  const { Part } = usePart(loadLayerLink, wanted);
  return wanted && Part ? <Part /> : null;
}

const loadProOff = () => import("./pro-off-notice").then((m) => m.ProOffNotice);
/** Its code comes with a link that asked for Professional mode while it's off. */
function ProOff() {
  const { Part } = usePart(loadProOff, useAppStore((s) => s.proAsked));
  return Part ? <Part /> : null;
}

const loadPushHint = () => import("../alerts/push-hint").then((m) => m.default);
const loadModesAhead = untilThere(() => import("./modes-ahead").then((m) => m.ModesAhead));
const loadOpenInApp = () => import("./open-in-app").then((m) => m.OpenInApp);
const loadPlaceQuestion = () => import("./place-question").then((m) => m.PlaceQuestion);

/** The example's map waits this long at most for the question. */
const ASKS_FIRST_MS = 5_000;
/** Whether this visit began at a link to a place. Read before the app writes into the address and the storage itself. */
const LINKED = (() => {
  if (typeof window === "undefined") return false;
  // Where site data is blocked, every visit is the first.
  const beenHere = savedIn(APP_STORE_KEY) != null;
  const linked = linkedPlace(window.location.search, DEFAULT_LOCATION, beenHere);
  if (!beenHere && !linked) {
    // A newcomer is asked before the example's map is drawn (daily/stage): on a phone that took the seconds the question waited.
    useAppStore.setState({ asksFirst: true });
    setTimeout(() => useAppStore.setState({ asksFirst: false }), ASKS_FIRST_MS);
    void preloadPart(loadPlaceQuestion);
  }
  return linked;
})();

/** Someone who hasn't said where they live is asked once. Its code is only for them. */
function useAsksPlace(): boolean {
  // Links to a layer or the Pro workspace have something of their own to say, in the same corner.
  const busy = useSharedLayer((s) => !!s.layer);
  return useAppStore((s) => s.hydrated && !s.proAsked && askForPlace({ location: s.location, asked: s.placeAsked, linked: LINKED })) && !busy;
}

export function AppShell() {
  const t = useT();
  // First: a layer's link is behind the #, which the next one doesn't keep.
  useLayerLink();
  useUrlSync(LINKED);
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
  const wanted = storeMode === "professional" && !professional ? "severe" : storeMode;
  // The button that was pressed lights up at once. The page behind it takes a phone a few hundred milliseconds to put
  // together: that happens in pieces, between which the screen goes on answering. Not when the app opens: there the
  // saved mode comes with the settings, and the default one mustn't show for a moment first.
  const opened = useDeferredValue(hydrated, false);
  const next = useDeferredValue(wanted);
  const mode = useShownMode(opened ? next : wanted, opened);
  useEarlyStorms();
  const location = useAppStore((s) => s.location);
  const forecast = useForecast();
  const now = useNow(60_000);
  const asks = useAsksPlace();
  const def = MODES[mode];
  const main = useRef<HTMLElement>(null);
  // A press that took its own button along ("Open radar") leaves the keyboard on the new page, whose name is read out;
  // not at the top of everything. After the old page has faded away. Not when the app opens.
  useEffect(() => {
    if (useAppStore.getState().previousMode) setTimeout(() => document.activeElement === document.body && main.current?.focus({ preventScroll: true }), 250);
  }, [mode]);
  const immersive = def.immersiveMap;
  const full = !immersive && !!def.fullWidth;

  const f = forecast.data;
  const { Part: PlaceQuestion } = usePart(loadPlaceQuestion, asks);
  // Only an iPhone has something to be told there, and only once its page is there.
  const quiet = useRest();
  const { Part: PushHint } = usePart(loadPushHint, PUSH_OFFERED && quiet && !!f && !asks && /iPhone|iPad|Macintosh/.test(navigator.userAgent));
  const { Part: OpenInApp } = usePart(loadOpenInApp, quiet);
  const { Part: ModesAhead } = usePart(loadModesAhead, quiet && hydrated);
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
        precipMm={f?.hourly.precip[i + 1] ?? f?.current.precip ?? null}
        hidden={immersive}
      />
      <Rail />
      <TopBar ownPlace={def.ownPlaceHeader} line={!full} />
      {asks && PlaceQuestion && <PlaceQuestion />}
      {!asks && PushHint && <PushHint />}
      <CommandPalette />
      {COMMUNITY_ENABLED && <Composer />}
      <AppUpdateNotice />
      {ModesAhead && <ModesAhead mode={mode} />}
      <LayerLink />
      <ProOff />
      <NamesWhenMissing />
      {/* The warning sheets any page opens, and the words for screen readers. It loads the place's warnings on every page. */}
      <OpeningHost />

      <main
        ref={main}
        id="main"
        tabIndex={-1}
        aria-label={t(def.label)}
        className={
          immersive
            ? // The map fills exactly the space the rail, the top bar and the phone tab bar leave.
              "fixed top-[var(--topbar-h)] right-0 bottom-[var(--tabbar-h)] left-[var(--rail-w)]"
            : full
              ? // The mode lays out everything right of the rail itself, edge to edge.
                "safe-sides relative w-full pt-[var(--topbar-h)] pb-[var(--tabbar-h)]"
              : cn("relative mx-auto w-full max-w-[1600px]", GUTTER, PAGE_PAD)
        }
      >
        {!immersive && !def.drawsOwnAlerts && (
          // `empty:hidden` drops the gap when there's no alert.
          <div className={cn("mb-4 space-y-2 empty:hidden", full && cn("pt-4", GUTTER))}>
            <AlertBanner />
          </div>
        )}
        {/* From the server's page to the saved mode nothing fades: it's the start. */}
        <SwapFade key={hydrated ? "app" : "start"} id={mode} className={(id) => (MODES[id as ModeId].immersiveMap ? "absolute inset-0" : undefined)}>
          {(id) => <View id={id as ModeId} ready={hydrated} />}
        </SwapFade>
        {/* At the page's end: over a page or a map it lay on their buttons. */}
        {!immersive && OpenInApp && <OpenInApp key={mode} className={cn("pt-6 pb-4", full && GUTTER)} />}
      </main>

      <TabBar />
    </>
  );
}
