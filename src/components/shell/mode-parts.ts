import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { create } from "zustand";
import { readEarlyStorms } from "@/hooks/queries";
import { preloadPart } from "@/hooks/use-part";
import { warmBrowserFeeds } from "@/lib/api/http";
import type { Connection } from "@/lib/connection";
import { askRest } from "@/lib/early";
import { modesAhead, openingMode } from "@/modes/ahead";
import type { ModeId } from "@/modes/registry";
import { APP_STORE_KEY, useAppStore } from "@/store/app-store";

/** Each mode is its own chunk: what is on screen first doesn't wait for the others. */
export const MODE_CODE: Record<ModeId, () => Promise<React.ComponentType>> = {
  daily: () => import("../modes/daily-mode").then((m) => m.DailyMode),
  severe: () => import("../modes/severe-mode").then((m) => m.SevereMode),
  drone: () => import("../modes/drone-mode").then((m) => m.DroneMode),
  angler: () => import("../modes/angler-mode").then((m) => m.AnglerMode),
  air: () => import("../modes/air-mode").then((m) => m.AirMode),
  professional: () => import("../pro/professional-workspace").then((m) => m.ProfessionalWorkspace),
};

/** The typeface of the figures on the radar, the rivers and the like. Daily starts without it (app/layout), so it comes with the other modes' code. */
function loadFiguresFont() {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono");
  if (family) void document.fonts?.load(`1em ${family}`).catch(() => {}); // the text that needs it asks again
}

/**
 * For the page's first moment, while React is still going over the server's markup: asks for the code of the mode about
 * to open and of the warnings feed, which would otherwise be asked for one after the other once it's done.
 */
export function loadOpeningCode() {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(APP_STORE_KEY);
  } catch {
    /* site data is blocked: the app starts with its defaults */
  }
  const mode = openingMode(window.location.search, saved);
  void preloadPart(MODE_CODE[mode]).then(askRest);
  warmBrowserFeeds();
  if (mode !== "daily") loadFiguresFont();
}

/** What decides the radar's first tab is read while the radar's code comes in. */
export function useEarlyStorms() {
  const qc = useQueryClient();
  useEffect(() => readEarlyStorms(qc), [qc]);
}

/** The screen in front has this long to itself before other modes' code is asked for. */
const FIRST_SCREEN_MS = 4000;
/** While its feeds are still on their way, look again after this. */
const BUSY_MS = 1000;

const useQuiet = create(() => ({ quiet: false }));
/** For <Link prefetch>: the page behind a link that's always there waits for the same quiet moment, or its code would share a slow line with the first screen's. */
export const useLinkAhead = () => (useQuiet((s) => s.quiet) ? null : false);

/** Once the open mode has settled, the others' code comes in while nothing else goes on: the first switch to each is as quick as the next. */
export function useModesAhead(mode: ModeId, ready: boolean) {
  const qc = useQueryClient();
  const professional = useAppStore((s) => s.professional);
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    const left = modesAhead(mode, professional, (navigator as { connection?: Connection }).connection);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let idle: number | undefined;
    const next = async () => {
      useQuiet.setState({ quiet: true });
      const id = left.shift();
      if (!id) return;
      loadFiguresFont();
      await preloadPart(MODE_CODE[id]);
      wait(0);
    };
    // One at a time, each in a quiet moment (Safari has no idle callback).
    const wait = (ms: number) => {
      if (stopped) return;
      timer = setTimeout(() => {
        if (qc.isFetching()) wait(BUSY_MS);
        else if ("requestIdleCallback" in window) idle = requestIdleCallback(() => void next(), { timeout: 5000 });
        else void next();
      }, ms);
    };
    wait(FIRST_SCREEN_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (idle != null) cancelIdleCallback(idle);
    };
  }, [mode, professional, ready, qc]);
}
