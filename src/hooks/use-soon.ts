"use client";

import { useSyncExternalStore } from "react";
import { slowConnection } from "@/lib/connection";

/** The page has this long to itself once it has loaded: longer where a map comes after the words. */
const quietMs = () => (window.location.pathname === "/" ? 4000 : 2000);

let soon = false;
let waiting = false;
let quiet = false;
const told = new Set<() => void>();

function begin() {
  if (quiet) return;
  quiet = true;
  // Someone who saves data gets the rest when they ask for it.
  soon = !slowConnection();
  told.forEach((fn) => fn());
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
 * page behind a link), so the first tap finds it there.
 */
export const useSoon = () => useSyncExternalStore(subscribe, () => soon, () => false);

/** The same, also for people who save data: for what has to work in a page left open for days, when this version's files are gone (the steps in a warning, the notification checks). */
export const useQuiet = () => useSyncExternalStore(subscribe, () => quiet, () => false);
