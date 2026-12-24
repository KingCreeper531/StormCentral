"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";
import { IS_STATIC_BUNDLE } from "@/lib/platform";

/**
 * next/link, but it gets the other page ready when someone reaches for the link (pointer, finger or keyboard) instead of
 * as soon as the link is on the screen. Cloudflare doesn't keep those answers, and with a dozen links in view every
 * opening of the app cost our server a dozen requests for pages hardly anyone goes on to: more than the weather itself.
 * On a phone the pages are in the app, so there it stays as Next.js does it.
 */
export default function Link({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [reached, setReached] = useState(false);
  const reach = () => setReached(true);
  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? prefetchFor(reached)}
      onPointerEnter={(e) => (reach(), onPointerEnter?.(e))}
      onTouchStart={(e) => (reach(), onTouchStart?.(e))}
      onFocus={(e) => (reach(), onFocus?.(e))}
    />
  );
}

/** `null` is Next.js's own way: as soon as the link is in view, which it is when somebody reaches for it. */
export const prefetchFor = (reached: boolean, onPhone = IS_STATIC_BUNDLE) => (reached || onPhone ? null : false);
