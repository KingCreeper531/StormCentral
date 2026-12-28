import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { create } from "zustand";
import { readEarlyStorms } from "@/hooks/queries";
import { isLoaded, preloadPart } from "@/hooks/use-part";
import { warmBrowserFeeds } from "@/lib/api/http";
import type { Connection } from "@/lib/connection";
import { askRest, mapFirst } from "@/lib/early";
import { awaitForecastCode } from "@/lib/forecast-code";
import { savedLang } from "@/lib/i18n/lang";
import { loadWords } from "@/lib/i18n/words";
import { modesAhead, openingMode } from "@/modes/ahead";
import type { ModeId } from "@/modes/registry";
import { APP_STORE_KEY, useAppStore } from "@/store/app-store";
import { loadOwnMap } from "../map/own-map-code";
import { radarMapCame } from "../radar/radar-map-came";

/** The page's own code took longer than this to come in, ms: a slow line, or a slow phone. */
const SLOW_START_MS = 1_500;
/** The radar's code waits this long at most for what shows the place's warnings. */
const WARNINGS_FIRST_MS = 4_000;
let warningsFirst: Promise<unknown> = Promise.resolve();

/** The radar's page waits this long at most, once its code is in, for the loading screen to say whether there's a warning. */
const WORDS_FIRST_MS = 400;
let saw = () => {};
/** The loading screen has shown the place's warning, or knows of none (map-loading). */
export const warningSaid = () => saw();
/** When the app opens. Later the page around it has said so for long. */
let saidFirst = () => Promise.resolve();
/**
 * Starting the page's code and putting the page together take a slow phone a second. The code comes so soon that this
 * began before the loading screen had shown the warning, and "Take cover now" waited for it.
 */
function sayFirst() {
  const said = new Promise<void>((ok) => (saw = ok));
  saidFirst = () => Promise.race([said, new Promise<void>((ok) => setTimeout(ok, WORDS_FIRST_MS))]);
}
let severeCode: Promise<typeof import("../modes/severe-mode-file")> | null = null;
function severePage() {
  severeCode ??= warningsFirst.then(() => import("../modes/severe-mode-file"));
  severeCode.catch(() => (severeCode = null)); // the next one asks again
  return severeCode;
}

/**
 * On a slow line the radar's code is by far the largest file, and what comes beside it takes as long as it does: the
 * warning for the place, long on the phone, waited seconds for the few KB that read it. So those come first, and the
 * loading screen shows it (app-shell: MapLoading). On a fast line they all come at once.
 */
export function afterWarnings(ready: readonly (Promise<unknown> | undefined)[], started: number): Promise<unknown> {
  if (started < SLOW_START_MS) return Promise.resolve();
  return Promise.race([Promise.allSettled(ready), new Promise((r) => setTimeout(r, WARNINGS_FIRST_MS))]);
}

/** Each mode is its own chunk: what is on screen first doesn't wait for the others. */
export const MODE_CODE: Record<ModeId, () => Promise<React.ComponentType>> = {
  daily: () => import("../modes/daily-mode").then((m) => m.DailyMode),
  severe: () => severePage().then((m) => saidFirst().then(() => m.start())),
  drone: () => import("../modes/drone-mode").then((m) => m.DroneModePage),
  angler: () => import("../modes/angler-mode").then((m) => m.AnglerModePage),
  air: () => import("../modes/air-mode").then((m) => m.AirModePage),
  professional: () => import("../pro/professional-page").then((m) => m.ProfessionalPage),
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
  // The words too: the page isn't drawn before it can speak its language.
  warningsFirst = afterWarnings([warmBrowserFeeds(), loadWords(savedLang(saved))], performance.now());
  if (mode === "severe") {
    sayFirst();
    // Right behind the page's own code: later it would share the line with all the country's warnings.
    const file = severePage().then((m) => m.radarMapFile());
    file.catch(() => {}); // the page asks again
    if (performance.now() >= SLOW_START_MS) mapFirst(file);
  }
  const code = preloadPart(MODE_CODE[mode]);
  void code.then(askRest);
  if (mode === "daily") awaitForecastCode(code);
  if (window.__ownMap) {
    void warningsFirst.then(loadOwnMap).catch(() => {}); // the map asks again
    // Its map comes a moment later on these pages too. The radar has its own time for it (radarMapFile).
    // Never import("maplibre-gl") itself: whoever asks for all of the library gets it all, and everybody else with them, 5 KB more.
    if (mode !== "severe") void warningsFirst.then(() => import("../map/own-map-start")).catch(() => {});
  }
  if (mode !== "daily") void warningsFirst.then(loadFiguresFont);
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

/** Calls `begin` once the open mode's code is in, or can't be had; what's returned calls it off. The radar's map has to be there: as long as its file can't be had, the page goes on asking for it. On a slow line the others' code would share the line with it. */
export function onceOpen(open: ModeId, begin: () => void): () => void {
  let on = true;
  // The radar's map is a part of its own, and the page asks for it in its own time (radar/map-stage).
  void preloadPart(MODE_CODE[open]).then(async () => {
    if (open === "severe" && isLoaded(MODE_CODE.severe)) await radarMapCame;
    if (on) begin();
  });
  return () => void (on = false);
}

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
      if (id === "severe") await severePage().then((m) => preloadPart(m.radarMap), () => {});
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
    const callOff = onceOpen(mode, () => wait(FIRST_SCREEN_MS));
    return () => {
      stopped = true;
      callOff();
      clearTimeout(timer);
      if (idle != null) cancelIdleCallback(idle);
    };
  }, [mode, professional, ready, qc]);
}
