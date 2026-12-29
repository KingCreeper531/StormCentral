"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { preloadPart } from "@/hooks/use-part";
import type { Connection } from "@/lib/connection";
import { modesAhead } from "@/modes/ahead";
import type { ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { loadFiguresFont, MODE_CODE, onceOpen, severePage, useQuiet } from "./mode-parts";

/** A screen somebody has just gone to has this long to itself before other modes' code is asked for. */
const SETTLES_MS = 4000;
/** While its feeds are still on their way, look again after this. */
const BUSY_MS = 1000;

/**
 * Headless, and drawn once the page is quiet (./app-shell): the other modes' code comes in while nothing else goes on,
 * so the first switch to each is as quick as the next.
 */
export function ModesAhead({ mode }: { mode: ModeId }) {
  const qc = useQueryClient();
  const professional = useAppStore((s) => s.professional);
  const first = useRef(mode);
  useEffect(() => {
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
    // The page has been quiet already where it opened.
    const callOff = onceOpen(mode, () => wait(mode === first.current ? 0 : SETTLES_MS));
    return () => {
      stopped = true;
      callOff();
      clearTimeout(timer);
      if (idle != null) cancelIdleCallback(idle);
    };
  }, [mode, professional, qc]);
  return null;
}
