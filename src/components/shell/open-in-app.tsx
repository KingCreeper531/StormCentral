"use client";

import { useIsFetching } from "@tanstack/react-query";
import { Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useForecast } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { isNativeApp } from "@/lib/platform";
import { inAppWebView } from "@/lib/native/app-shell-facts";
import { buttonClass, IconButton } from "../ui/button";

const KEY = "stormcentral:open-in-app-dismissed";
const PACKAGE = "io.github.kingcreeper531.stormcentral";
/** Our own page says which file is for whom; GitHub's is a list of names. */
const DOWNLOAD = "https://www.stormcentralwx.com/#download";

/** computer: a Mac, or one with Linux, whose app isn't opened from a page. */
type Target = "android" | "windows" | "computer";

/** Which app there is for this browser's device; none for an iPhone or iPad (which says it's a Mac), or a Chromebook. */
export function appFor(ua: string, touchPoints: number): Target | null {
  if (/Android/i.test(ua)) return "android";
  if (/Windows NT/i.test(ua)) return "windows";
  return (/Macintosh/.test(ua) && touchPoints < 2) || /X11; .*Linux/.test(ua) ? "computer" : null;
}

/**
 * Website only (not inside the apps): on Android and Windows browsers, offers
 * to open the installed app, or download it; on a Mac or with Linux, to download it. Android also opens the app
 * straight from links via App Links (assetlinks.json); this covers typing the
 * address. Dismissing hides it for 30 days.
 */
export function OpenInApp({ className }: { className?: string }) {
  const t = useT();
  const [target, setTarget] = useState<Target | null>(null);

  useEffect(() => {
    if (isNativeApp() || inAppWebView() || desktopBridge()) return;
    try {
      const until = Number(localStorage.getItem(KEY) ?? 0);
      if (until > Date.now()) return;
    } catch {
      /* storage blocked: show it */
    }
    const found = appFor(navigator.userAgent, navigator.maxTouchPoints);
    // Decided after mount so server markup and first render match.
    const id = requestAnimationFrame(() => setTarget(found));
    return () => cancelAnimationFrame(id);
  }, []);

  // Not before the page is whole: until then it stood in the middle, and moved down as the rest came in.
  const loaded = !!useForecast().data;
  const quiet = useIsFetching() === 0;
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    if (whole || !loaded || !quiet) return;
    const id = setTimeout(() => setWhole(true), 500);
    return () => clearTimeout(id);
  }, [whole, loaded, quiet]);

  if (!target || !whole) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, String(Date.now() + 30 * 86_400_000));
    } catch {
      /* ignore */
    }
    setTarget(null);
  };
  // Android: the intent opens the app, or falls back to the download page when it isn't installed.
  const open =
    target === "android"
      ? `intent://${location.host}${location.pathname}#Intent;scheme=https;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(DOWNLOAD)};end`
      : "stormcentral://open";

  return (
    <div data-chrome className={className}>
      <div
        role="region"
        aria-label={t("Storm Central app")}
        className="surface flex max-w-[420px] flex-wrap items-center gap-3 py-2 pr-2 pl-3"
      >
        <Smartphone className="size-4 shrink-0 text-ink-3" aria-hidden />
        <p className="min-w-0 flex-1 basis-20 text-[0.8125rem] text-ink-2">
          {t(target === "android" ? "{app} adds warning notifications and a widget." : "{app} for Windows, Mac and Linux adds warning notifications and a tray icon.")
            .split(/(\{app\})/)
            .map((part, i) =>
              part === "{app}" ? (
                <span key={i} className="font-medium text-ink">
                  {t("Storm Central app")}
                </span>
              ) : (
                part
              ),
            )}
        </p>
        {target !== "computer" && (
          <a href={open} className={buttonClass("primary", "sm")}>
            {t("Open")}
          </a>
        )}
        <a href={DOWNLOAD} target="_blank" rel="noreferrer" className={buttonClass(target === "computer" ? "primary" : "secondary", "sm")}>
          {t("Get it")}
        </a>
        <IconButton label={t("Dismiss")} size="sm" onClick={dismiss}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
