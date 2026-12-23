"use client";

/**
 * Another site's page, opened without leaving the installed apps: an in-app browser tab on Android
 * (android/.../OutsidePagePlugin.java), a window of the app on Windows and Mac (desktop/outside.mjs). Neither gives
 * the page any way into Storm Central. On the web, and in apps from before they could, a link just opens a new tab
 * or the person's browser.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { currentLang } from "@/lib/i18n/use-t";
import { desktopBridge } from "./desktop";

interface OutsidePagePlugin {
  /** Rejects when the phone has no browser that can. */
  open(o: { url: string; dark: boolean; bar?: string }): Promise<void>;
}
const outsidePage = registerPlugin<OutsidePagePlugin>("OutsidePage");

/** The https address of an outside page, or null: nothing else is ever opened inside the app. */
export function outsideUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    // Sites answer https at the address they gave without it.
    if (u.protocol === "http:" && !u.port) u.protocol = "https:";
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** Whether this app can show outside pages itself. */
export const opensOutsidePages = () => !!desktopBridge()?.openOutsidePage || (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("OutsidePage"));

/** Opens `raw` inside the app. False when the app can't, or didn't: the link then opens the way links do. */
export async function openOutsidePage(raw: string): Promise<boolean> {
  const url = outsideUrl(raw);
  if (!url || !opensOutsidePages()) return false;
  try {
    // The bar above the page takes the color of the app's own, whatever theme is on (lib/theme.ts keeps it here).
    const bar = document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? undefined;
    const desktop = desktopBridge();
    if (desktop?.openOutsidePage) return await desktop.openOutsidePage(url, { bar, lang: currentLang() });
    await outsidePage.open({ url, bar, dark: document.documentElement.dataset.theme !== "light" });
    return true;
  } catch {
    return false;
  }
}
