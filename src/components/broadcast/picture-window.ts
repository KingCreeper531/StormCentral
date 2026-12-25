"use client";

import { usePathname } from "next/navigation";
import { create } from "zustand";
import { useMediaQuery } from "@/hooks/use-media-query";
import { airFormat } from "@/lib/broadcast/layout";
import { openPicture, pictureName, pictureSize, pictureUrl, type AirLink, type PictureNews, type PictureState } from "@/lib/broadcast/link";
import { desktopBridge } from "@/lib/native/desktop";
import { isNativeApp } from "@/lib/platform";
import { inAppWebView } from "@/lib/native/app-shell-facts";
import { useBroadcastStore } from "@/store/broadcast-store";

/** The picture's window as the controls see it (lib/broadcast/link.ts). */
interface PictureWindow {
  state: PictureState;
  news: PictureNews | null;
  /** The scan on screen there, so the preview shows the same one. */
  scan: number | null;
}
export const NO_PICTURE: PictureWindow = { state: "none", news: null, scan: null };
export const usePicture = create<PictureWindow>()(() => NO_PICTURE);

/** It's there: open, or covered by other windows. */
export const isThere = (state: PictureState) => state === "open" || state === "covered";

/** Whether the picture is a vertical one: the one on air, or the one that would open. */
export function useTall(): boolean {
  const format = useBroadcastStore((s) => s.format);
  const { state, news } = usePicture();
  // Where the picture shares this window it has its shape; one of its own opens wide.
  const apart = usePathname() === "/broadcast/desk" && canOpenPicture();
  const here = useMediaQuery("(max-aspect-ratio: 799/1000)");
  if (format !== "auto") return format === "tall";
  if (isThere(state) && news?.width && news.height) return airFormat(news.width, news.height).tall;
  return !apart && here;
}

/** The controls' side of the link, and the window they opened. Not state: nothing on the page shows them. */
const held: { link: AirLink | null; win: Window | null; desk: string } = { link: null, win: null, desk: "" };
export const holdLink = (desk: string, link: AirLink | null) => {
  held.desk = desk;
  held.link = link;
};
export const airLink = () => held.link;

/** Whether this browser or app can give the picture a window of its own: a computer's, not a phone's or tablet's. */
export function canOpenPicture(): boolean {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return false;
  if (inAppWebView() || isNativeApp()) return false;
  const shell = desktopBridge();
  if (shell && !shell.pictureWindow) return false;
  // A tablet with a mouse still opens windows on top of each other.
  return !/Android|iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
}

/** Opens the picture. False when the browser blocked it. */
export function openPictureWindow(): boolean {
  held.win = openPicture(held.desk, useBroadcastStore.getState().format === "tall");
  if (!held.win) return false;
  held.link?.expect();
  return true;
}

/**
 * Brings the picture to the front, or opens it again when it's gone. Without
 * an address the window that has the name comes back as it is; after a reload
 * of the controls that's the only way to it.
 */
export function showPictureWindow(): boolean {
  if (!isThere(usePicture.getState().state)) return openPictureWindow();
  const win = held.win && !held.win.closed ? held.win : window.open("", pictureName(held.desk));
  if (!win) return false;
  held.win = win;
  try {
    if (win.location.href === "about:blank") win.location.replace(pictureUrl(held.desk));
  } catch {
    // Another page in it by now: leave it.
  }
  win.focus();
  return true;
}

export const FULL_SCREEN = "stormcentral:full-screen";

/**
 * Asks the picture to fill its screen. A window may only do that after a
 * click of its own; Chrome lets the controls pass theirs on. False: the person
 * has to do it there.
 */
export function fullScreenPicture(): void {
  showPictureWindow();
  const options = { targetOrigin: window.location.origin, delegate: "fullscreen" };
  try {
    held.win?.postMessage(FULL_SCREEN, options as WindowPostMessageOptions);
  } catch {
    // Older browsers refuse the unknown option: the note says what to press.
  }
}

/** Ends the broadcast: the picture's window closes. */
export function endPicture() {
  held.link?.end();
  const { win } = held;
  held.win = null;
  // It closes itself when it hears that. Closed from here at once it might still think it's on air, and ask.
  setTimeout(() => {
    try {
      win?.close();
    } catch {
      // Already gone.
    }
  }, 1000);
}

/** Window pixels to one of the picture's: on air now, or in the window that would open. */
export function airScale(news: PictureNews | null, tall: boolean): number {
  if (news?.width && news.height) return airFormat(news.width, news.height).k;
  const { width, height } = pictureSize(tall, { width: window.screen.availWidth, height: window.screen.availHeight });
  return airFormat(width, height).k;
}
