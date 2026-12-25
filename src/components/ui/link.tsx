"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";
import { useSoon } from "@/hooks/use-soon";
import { IS_STATIC_BUNDLE } from "@/lib/platform";

/**
 * next/link, but it doesn't get every page ready as soon as its link is on the screen: with a dozen links in view, every
 * opening of the app cost our server a dozen requests for pages hardly anyone goes on to, more than the weather itself.
 * The main screens are fetched once this page is done and quiet (hooks/use-soon: with their code they'd be in its way
 * while it starts), so switching to them stays instant (the server has those answers in memory: lib/server/pages.ts);
 * any other, and all of them for someone who saves data, when someone reaches for the link (pointer, finger or keyboard).
 * On a phone the pages are in the app, so there it stays as Next.js does it.
 */
export default function Link({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [reached, setReached] = useState(false);
  const soon = useSoon();
  const reach = () => setReached(true);
  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? prefetchFor(reached || (soon && isMainScreen(props.href)))}
      onPointerEnter={(e) => (reach(), onPointerEnter?.(e))}
      onTouchStart={(e) => (reach(), onTouchStart?.(e))}
      onFocus={(e) => (reach(), onFocus?.(e))}
    />
  );
}

/** `null` is Next.js's own way: as soon as the link is in view. */
export const prefetchFor = (wanted: boolean, onPhone = IS_STATIC_BUNDLE) => (wanted || onPhone ? null : false);

export const isMainScreen = (href: ComponentProps<typeof NextLink>["href"]) => typeof href === "string" && /^\/(news|settings|community|alerts|history)?$/.test(href);
