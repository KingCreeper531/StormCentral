"use client";

import NextLink from "next/link";
import { useState, useSyncExternalStore, type ComponentProps } from "react";
import { IS_STATIC_BUNDLE } from "@/lib/platform";

/**
 * next/link, but it doesn't get every page ready as soon as its link is on the screen: with a dozen links in view, every
 * opening of the app cost our server a dozen requests for pages hardly anyone goes on to, more than the weather itself.
 * The main screens are fetched once this page has come to rest, so switching to them stays instant (the server has those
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

/** The page has loaded, and what it asked for on opening is mostly in. */
let atRest = false;
const AT_REST_MS = 3_000;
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
    const soon = () => setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(rest, { timeout: 3_000 }) : rest()), AT_REST_MS);
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon, { once: true });
  }
  return () => void listeners.delete(changed);
}
