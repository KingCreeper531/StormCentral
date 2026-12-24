"use client";

import NextLink from "next/link";
import { useState, useSyncExternalStore, type ComponentProps } from "react";
import { IS_STATIC_BUNDLE } from "@/lib/platform";

/**
 * next/link, but it doesn't get every page ready as soon as its link is on the screen: with a dozen links in view, every
 * opening of the app cost our server a dozen requests for pages hardly anyone goes on to, more than the weather itself.
 * The main screens are fetched as soon as this page leaves the browser a moment, so switching to them stays instant (the server has those
 * answers in memory: lib/server/pages.ts); any other when someone reaches for its link (pointer, finger or keyboard).
 * On a phone the pages are in the app, so there it stays as Next.js does it.
 */
export default function Link({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [reached, setReached] = useState(false);
  const rests = useSyncExternalStore(whenAtRest, () => atRest, () => false);
  const reach = () => setReached(true);
  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? prefetchFor(reached || (rests && isMainScreen(props.href)))}
      onPointerEnter={(e) => (reach(), onPointerEnter?.(e))}
      onTouchStart={(e) => (reach(), onTouchStart?.(e))}
      onFocus={(e) => (reach(), onFocus?.(e))}
    />
  );
}

/** `null` is Next.js's own way: as soon as the link is in view. */
export const prefetchFor = (wanted: boolean, onPhone = IS_STATIC_BUNDLE) => (wanted || onPhone ? null : false);

export const isMainScreen = (href: ComponentProps<typeof NextLink>["href"]) => typeof href === "string" && /^\/(news|settings|community|alerts|history)?$/.test(href);

/** The browser has nothing more pressing to do. Not much later: on a slow connection these would wait behind the hazard map. */
let atRest = false;
const listeners = new Set<() => void>();
let waiting = false;

function whenAtRest(changed: () => void) {
  listeners.add(changed);
  if (!waiting) {
    waiting = true;
    const rest = () => {
      atRest = true;
      for (const l of listeners) l();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(rest, { timeout: 1_000 });
    else setTimeout(rest, 300);
  }
  return () => void listeners.delete(changed);
}
