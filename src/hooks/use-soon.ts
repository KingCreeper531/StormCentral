"use client";

import { useSyncExternalStore } from "react";
import { slowConnection } from "@/lib/connection";
import { afterOpening } from "@/lib/early";

/** The page has this long to itself once it has loaded: longer where a map comes after the words. */
const quietMs = () => (window.location.pathname === "/" ? 4000 : 2000);

/** How far the page is: 1 quiet, 2 the radar's map is there too, 3 the same and nobody saves data. */
let stage = 0;
let waiting = false;
const told = new Set<() => void>();
const reach = (n: number) => {
  stage = n;
  told.forEach((fn) => fn());
};

function begin() {
  if (stage) return;
  reach(1);
  // Someone who saves data gets the rest when they ask for it.
  void afterOpening().then(() => reach(slowConnection() ? 2 : 3));
}

/** Starts the wait, once per visit: until the page is done and idle. */
function wait() {
  if (waiting) return;
  waiting = true;
  const idle = () => setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(begin, { timeout: 5000 }) : begin()), quietMs());
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}

const subscribe = (fn: () => void) => {
  told.add(fn);
  wait();
  return () => void told.delete(fn);
};
const useStage = (n: number) => useSyncExternalStore(subscribe, () => stage >= n, () => false);

/**
 * True once the first screen is done and nothing much goes on: the time to fetch what a tap may open next (a dialog, the
 * page behind a link), so the first tap finds it there. Where the page opens with the radar, its map comes first: on a slow line that takes far longer than the quiet moment.
 */
export const useSoon = () => useStage(3);

/** The same, also for people who save data: for what has to work in a page left open for days, when this version's files are gone (the notification checks). */
export const useRest = () => useStage(2);

/** Only quiet, the radar's map may still be on its way: for the words about warnings and what says them. */
export const useQuiet = () => useStage(1);
