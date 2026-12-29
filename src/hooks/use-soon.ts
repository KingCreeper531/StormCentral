"use client";

import { useSyncExternalStore } from "react";
import { slowConnection } from "@/lib/connection";
import { afterOpening } from "@/lib/early";

/** The page has this long to itself once it has loaded: longer where a map comes after the words. */
const quietMs = () => (window.location.pathname === "/" ? 4000 : 2000);

let soon = false;
let rest = false;
let waiting = false;
let quiet = false;
const told = new Set<() => void>();

function begin() {
  if (quiet) return;
  quiet = true;
  told.forEach((fn) => fn());
  void afterOpening().then(() => {
    rest = true;
    // Someone who saves data gets the rest when they ask for it.
    soon = !slowConnection();
    told.forEach((fn) => fn());
  });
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

/**
 * True once the first screen is done and nothing much goes on: the time to fetch what a tap may open next (a dialog, the
 * page behind a link), so the first tap finds it there. Where the page opens with the radar, its map comes first: on a slow line that takes far longer than the quiet moment.
 */
export const useSoon = () => useSyncExternalStore(subscribe, () => soon, () => false);

/** The same, also for people who save data: for what has to work in a page left open for days, when this version's files are gone (the notification checks). */
export const useRest = () => useSyncExternalStore(subscribe, () => rest, () => false);

/** Only quiet, the radar's map may still be on its way: for the words about warnings and what says them. */
export const useQuiet = () => useSyncExternalStore(subscribe, () => quiet, () => false);
