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
import { readWarningsFirst } from "@/hooks/queries";
import { isTransient, retryDelay } from "@/lib/api/http";
import { putRightAtTheBorder } from "@/lib/border-forecast";
import { trueNow } from "@/lib/feeds/true-time";
import { isTheirsAfterAll, wasWatched } from "@/lib/first-visit";
import { followAppLinks } from "@/lib/native/app-links";
import { COMMUNITY_ENABLED, IS_STATIC_BUNDLE } from "@/lib/platform";
import { themeVars } from "@/lib/addons/manifest";
import { applyCustomVars, applyTheme, resolveTheme, restoreBootTheme, sunTheme } from "@/lib/theme";
import { selectActiveTheme, useAddonsStore } from "@/store/addons-store";
import { useAlertsStore } from "@/store/alerts-store";
import { useChaserStore } from "@/store/chaser-store";
import { savedLang } from "@/lib/i18n/lang";
import { useLang } from "@/lib/i18n/use-t";
import { loadWords } from "@/lib/i18n/words";
import { APP_STORE_KEY, useAppStore } from "@/store/app-store";

/** Only small, location-scoped feeds are persisted for instant cold starts. */
const PERSISTED = new Set(["forecast", "air", "kp", "climate"]);

/** The browser's local storage; undefined on the server and when site data is blocked (reading it throws then). */
export function browserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The saved settings as they lie in storage: null when there are none, or when site data is blocked. */
const savedSettings = () => browserStorage()?.getItem(APP_STORE_KEY) ?? null;

// A page in another language than English needs its words: they come in while React goes over the server's markup.
if (typeof window !== "undefined") void loadWords(savedLang(savedSettings()));

interface RestorableStore {
  persist?: { rehydrate: () => unknown };
  setState: (partial: { hydrated: boolean }) => unknown;
}

/**
 * Restores the stores' saved settings. With no storage, zustand gives a store
 * no persist API: it keeps its defaults and counts as restored, so the app
 * still renders.
 */
export function restoreStores(stores: readonly RestorableStore[] = [useAppStore, useAlertsStore, useAddonsStore, useChaserStore]) {
  for (const store of stores) {
    if (store.persist) void store.persist.rehydrate();
    else store.setState({ hydrated: true });
  }
}

/**
 * All of them. The first time that these settings are read by a version that knows of it, it's written down whether the
 * example's place has its warnings sent: ones switched on later don't pass for that.
 */
export function restoreAll() {
  const saved = savedSettings();
  restoreStores();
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

  useLayoutEffect(restoreBootTheme, []);

  useEffect(() => putRightAtTheBorder(queryClient), [queryClient]);

  useEffect(() => {
    if (IS_STATIC_BUNDLE) return;
    if (/[?&]version=/.test(window.location.search)) void import("@/lib/loaded-again").then((m) => m.loadedAgain(), () => {}); // lib/version-param
    // Early on, while its file is certainly there: a page that's open for days may be from a version whose files are gone.
    let stop = () => {};
    const start = setTimeout(() => void import("@/lib/newer-version").then((m) => (stop = m.watchForNewer(queryClient)), () => {}), 10_000);
    return () => {
      clearTimeout(start);
      stop();
    };
  }, [queryClient]);

  useEffect(() => {
    restoreAll();
    // Android: a link to the website that opened the app goes to its page.
    void followAppLinks();
    // Not in the Android bundle: its assets come from the app's local file server.
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production" && !IS_STATIC_BUNDLE) {
      // Only with "?push" does it load what our server can wake (public/sw.js).
      navigator.serviceWorker.register(pushConcerns() ? "/sw.js?push" : "/sw.js").catch(() => {
        /* radar still works, just without the persistent tile cache */
      });
      // A first visit: by then it has loaded what it needs.
      if (!navigator.serviceWorker.controller) setTimeout(() => void import("@/lib/tell-files").then((m) => m.tellFiles()).catch(() => {}), 5000);
    }
  }, []);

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
  // Switched off once, the example's warnings don't come back with the next ones.
  const off = useAlertsStore((s) => s.hydrated && !s.settings.enabled);
  const exampleWatched = useAppStore((s) => s.exampleWatched);
  useEffect(() => {
    if (hydrated && off && exampleWatched) useAppStore.setState({ exampleWatched: false });
  }, [hydrated, off, exampleWatched]);
  const custom = useAddonsStore(selectActiveTheme);
  const addonsHydrated = useAddonsStore((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated || !addonsHydrated) return;
    applyCustomVars(custom ? themeVars(custom) : null);
    // Vivid-sky themes switch on the bright animated sky (weather-background, globals.css).
    if (custom?.sky) document.documentElement.dataset.sky = custom.sky;
    else delete document.documentElement.dataset.sky;
    // Built-in looks a theme can ask for (globals.css, WeatherIcon): the dot font, dot-grid icons, pill corners.
    const root = document.documentElement;
    for (const key of ["font", "icons", "corners"] as const) {
      const v = custom?.[key];
      if (v) root.dataset[key] = v;
      else delete root.dataset[key];
    }
    if (custom?.followSun) {
      // Light while the sun is up at the selected location (civil twilight counts as day), dark at night.
      const apply = () => {
        const { lat, lon } = useAppStore.getState().location;
        applyTheme(sunTheme(trueNow(), lat, lon));
      };
      apply();
      const id = setInterval(apply, 5 * 60_000);
      const unsub = useAppStore.subscribe((s, prev) => s.location !== prev.location && apply());
      return () => {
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
  }, [themePref, hydrated, custom, addonsHydrated]);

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
      {COMMUNITY_ENABLED && <ChaserBeaconWhenSharing />}
    </PersistQueryClientProvider>
  );
}
