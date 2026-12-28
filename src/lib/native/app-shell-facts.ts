import { isNativeApp } from "@/lib/platform";

/** Added to the Android app's user agent (capacitor.config.ts appendUserAgent). */
export const APP_USER_AGENT = "StormCentralApp";

/**
 * True inside the Android app's web view even where Capacitor's bridge isn't
 * (the backup server it falls back to), so the app's native features aren't
 * there; isNativeApp() says whether they are.
 */
export function inAppWebView(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes(APP_USER_AGENT);
}

/** Whether this build of the Android app carries one of its own plugins, by the list Android puts on the page (what Capacitor's isPluginAvailable reads, without its library). */
export function hasNativePlugin(name: string): boolean {
  if (!isNativeApp()) return false;
  const headers = (window as { Capacitor?: { PluginHeaders?: { name: string }[] } }).Capacitor?.PluginHeaders;
  return !!headers?.some((h) => h.name === name);
}
