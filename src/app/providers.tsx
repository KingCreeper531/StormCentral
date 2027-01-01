"use client";

import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useLayoutEffect, useState } from "react";
import { AlertWatcher } from "@/components/alerts/alert-watcher";
import { pushConcerns, PushKeeper } from "@/components/alerts/push-keeper";
import { ClockWatcher } from "@/components/shell/clock-watcher";
import { DesktopTraySync } from "@/components/shell/desktop-tray-sync";
import { LocationFollower } from "@/components/shell/location-follower";
import { ChaserBeaconWhenSharing } from "@/components/community/chaser-beacon-when-sharing";
import { readWarningsFirst, showKeptWarnings } from "@/hooks/queries";
import { isTransient, retryDelay } from "@/lib/api/http";
import { trueNow } from "@/lib/feeds/true-time";
import { forecastCode } from "@/lib/forecast-code";
import { isTheirsAfterAll, wasWatched } from "@/lib/first-visit";
import { COMMUNITY_ENABLED, IS_STATIC_BUNDLE, isNativeApp } from "@/lib/platform";
import { applyCustomVars, applyTheme, resolveTheme, restoreBootTheme, shownTheme, type Theme } from "@/lib/theme";
import type { AddonsParts } from "@/store/addons-store";
import { useAlertsStore } from "@/store/alerts-store";
import { ADDONS } from "@/store/late";
import { isComing, restore, savedIn, useFrom, useLate } from "@/store/late-store";
import { savedLang } from "@/lib/i18n/lang";
import { useLang } from "@/lib/i18n/use-t";
import { untilThere } from "@/lib/until-there";
import { loadWords } from "@/lib/i18n/words";
import { APP_STORE_KEY, useAppStore } from "@/store/app-store";

/** Only small, location-scoped feeds are persisted for instant cold starts. */
const PERSISTED = new Set(["forecast", "air", "kp", "climate"]);

/** It comes with the code that gets the forecast (lib/forecast-code), which can't be there sooner. */
const borderCode = untilThere(forecastCode);

/** The browser's local storage; undefined on the server and when site data is blocked (reading it throws then). */
export function browserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

const savedSettings = savedIn.bind(null, APP_STORE_KEY);

// A page in another language than English needs its words: they come in while React goes over the server's markup.
if (typeof window !== "undefined") void loadWords(savedLang(savedSettings()));
// Whoever goes by the phone's position has its warnings follow at once: that code comes along with the page's own.
if (savedSettings()?.includes('"source":"gps"')) void import("@/lib/follow-phone").catch(() => {});

/**
 * Restores the saved settings and alerts; other stores do that as they arrive (store/late-store). The first
 * time that these settings are read by a version that knows of it, it's written down whether the example's place has its
 * warnings sent: ones switched on later don't pass for that.
 */
export function restoreAll() {
  const saved = savedSettings();
  for (const store of [useAppStore, useAlertsStore]) restore(store);
  if (saved && !saved.includes('"exampleWatched"')) useAppStore.setState((s) => ({ exampleWatched: wasWatched(s.location, useAlertsStore.getState()) }));
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          refetchOnWindowFocus: true,
          refetchIntervalInBackground: false,
          // Busy or unreachable services get a few tries with backoff; bad params and 404s don't.
          retry: (count, err) => count < 4 && isTransient(err),
          retryDelay,
          gcTime: 30 * 60_000,
        },
      },
    });
    if (typeof window !== "undefined") void readWarningsFirst(client, savedSettings());
    return client;
  });
  // With no storage (SSR) this is a no-op persister, so the tree is identical on both sides.
  const [persister] = useState(() =>
    createSyncStoragePersister({
      storage: browserStorage(),
      key: "stormcentral:queries",
      throttleTime: 2000,
    }),
  );

  const [Old, setOld] = useState<React.ComponentType>();
  useLayoutEffect(restoreBootTheme, []);
  useLayoutEffect(() => window.__started?.(), []); // lib/not-started

  useEffect(() => {
    let [on, stop] = [true, () => {}];
    void borderCode().then((m) => on && (stop = m.putRightAtTheBorder(queryClient)));
    return () => {
      on = false;
      stop();
    };
  }, [queryClient]);

  useEffect(() => {
    if (IS_STATIC_BUNDLE) return;
    if (/[?&]version=/.test(window.location.search)) void import("@/lib/loaded-again").then((m) => m.loadedAgain(), () => {}); // lib/version-param
    // Early on, while its file is certainly there: a page that's open for days may be from a version whose files are gone.
    let stop = () => {};
    const start = setTimeout(() => {
      void import("@/lib/open-page").then(
        (m) => {
          stop = m.watchOpenPage(queryClient);
          setOld(() => m.OldPage);
        },
        () => {},
      );
    }, 10_000);
    return () => {
      clearTimeout(start);
      stop();
    };
  }, [queryClient]);

  // The place's warnings again soon where a storm may be near. In time for the first one, 15 seconds after the page's own.
  useEffect(() => {
    let stop = () => {};
    const start = setTimeout(() => void import("@/hooks/ask-sooner").then((m) => (stop = m.askSooner(queryClient)), () => {}), 8000);
    return () => {
      clearTimeout(start);
      stop();
    };
  }, [queryClient]);

  useEffect(() => {
    restoreAll();
    // With a connection the weather service and our server get a moment for a newer list first.
    setTimeout(showKeptWarnings, navigator.onLine ? 3000 : 0, queryClient);
    // Android: a link to the website that opened the app goes to its page.
    if (isNativeApp()) void untilThere(() => import("@/lib/native/app-links"))().then((m) => m.followAppLinks());
    // Not in the Android bundle: its assets come from the app's local file server.
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production" && !IS_STATIC_BUNDLE) {
      // Only with "?push" does it load what our server can wake (public/sw.js).
      navigator.serviceWorker.register(pushConcerns() ? "/sw.js?push" : "/sw.js").catch(() => {
        /* radar still works, just without the persistent tile cache */
      });
      const first = !navigator.serviceWorker.controller;
      // By then a first visit has loaded what it needs.
      setTimeout(() => void import("@/lib/tell-files").then((m) => m.tellFiles(first)).catch(() => {}), 5000);
    }
  }, [queryClient]);

  // Keep the document's theme in step with the setting (and the OS, for "system").
  // A custom theme from GitHub wins: its base picks light or dark.
  const themePref = useAppStore((s) => s.theme);
  const hydrated = useAppStore((s) => s.hydrated);
  // Before the paint: nobody's own place shows as an example first.
  const location = useAppStore((s) => s.location);
  const theirs = useAlertsStore((s) => s.hydrated && isTheirsAfterAll(location, s));
  useLayoutEffect(() => {
    const { location, setLocation } = useAppStore.getState();
    if (hydrated && theirs) setLocation({ ...location, source: "search" });
  }, [hydrated, theirs]);
  const addons = useLate<AddonsParts>(ADDONS);
  const custom = useFrom(addons?.store, (s) => addons!.selectActiveTheme(s), null);
  useEffect(() => {
    // Until the code for a theme of theirs is here, the colors stay that the page began with (lib/theme-boot).
    if (!hydrated || isComing(ADDONS)) return;
    const wear = (theme: Theme) => {
      const look = addons && custom ? addons.themeLook(custom, theme) : null;
      applyCustomVars(look && look.vars, look?.parts);
    };
    wear(custom?.followSun ? shownTheme() : (custom?.base ?? "dark"));
    // Vivid-sky themes switch on the bright animated sky (weather-background, globals.css), and there are built-in looks a
    // theme can ask for (globals.css, WeatherIcon): the dot font, dot-grid icons, pill corners.
    const root = document.documentElement;
    for (const key of ["sky", "font", "icons", "corners"] as const) {
      const v = custom?.[key];
      if (typeof v === "string") root.dataset[key] = v;
      else delete root.dataset[key];
    }
    if (custom?.followSun) {
      // Light while the sun is up at the selected location (civil twilight counts as day), dark at night.
      let on = true;
      const apply = () =>
        void import("@/lib/sun-theme").then((m) => {
          const { lat, lon } = useAppStore.getState().location;
          if (!on) return;
          const now = m.sunTheme(trueNow(), lat, lon);
          // Its night can have colors and looks of its own.
          if (now !== shownTheme()) wear(now);
          applyTheme(now);
        }, () => {});
      apply();
      const id = setInterval(apply, 5 * 60_000);
      const unsub = useAppStore.subscribe((s, prev) => s.location !== prev.location && apply());
      return () => {
        on = false;
        clearInterval(id);
        unsub();
      };
    }
    if (custom) {
      applyTheme(custom.base);
      return;
    }
    applyTheme(resolveTheme(themePref));
    if (themePref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyTheme(resolveTheme("system"));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themePref, hydrated, custom, addons]);

  // <html lang> follows the app language (screen readers and hyphenation use it).
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        // Three days: with no signal the saved forecast still covers the days ahead (the Daily page labels it as saved).
        maxAge: 72 * 3_600_000,
        // Bump when a persisted query's shape changes, so data saved by an older version is dropped.
        buster: "v2",
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === "success" && PERSISTED.has(String(q.queryKey[0])),
        },
      }}
    >
      {children}
      {/* Headless: warning/custom-alert checks, the right time on a device whose clock is wrong and the Windows tray temperature. */}
      <AlertWatcher />
      <PushKeeper />
      <ClockWatcher />
      <DesktopTraySync />
      <LocationFollower />
      {Old && <Old />}
      {COMMUNITY_ENABLED && <ChaserBeaconWhenSharing />}
    </PersistQueryClientProvider>
  );
}
