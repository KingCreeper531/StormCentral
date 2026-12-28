/** What this browser can do about warnings while it's closed. */
import { desktopBridge } from "../native/desktop";
import { IS_STATIC_BUNDLE, isNativeApp, PUSH_OFFERED } from "../platform";
import { inAppWebView } from "@/lib/native/app-shell-facts";
import { wasSwitchedOn } from "./store";

/**
 * can: here and now. add: Safari on an iPhone, where the site has to go on the Home Screen first. update: an iPhone with
 * an iOS before 16.4. safari: another browser on an iPhone. ipad: the same as on an iPhone, said in a sentence. no: not at
 * all, or not from here (the Android, Windows, Mac and Linux apps check by themselves), or it isn't offered.
 */
export type PushDevice = "can" | "add" | "update" | "safari" | "ipad" | "no";

export interface Browser {
  userAgent: string;
  touchPoints: number;
  /** Opened from the Home Screen. */
  standalone: boolean;
  /** Service worker, push and notifications are all there. */
  able: boolean;
}

/** Other browsers on iOS say Safari too, and who they are. So do apps that show pages in a window of their own. */
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser|Brave|FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|musical_ly/i;

export function pushDevice({ userAgent: ua, touchPoints, standalone, able }: Browser): PushDevice {
  const iPhone = /iPhone|iPod/.test(ua);
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (!iPhone && !iPad) return able ? "can" : "no";
  if (able && standalone) return "can";
  const [, major, minor] = /Version\/(\d+)\.(\d+)/.exec(ua) ?? /OS (\d+)_(\d+)/.exec(ua) ?? [];
  if (major && Number(major) + Number(minor) / 100 < 16.04) return "update";
  if (standalone) return "no";
  if (iPad) return "ipad";
  return NOT_SAFARI.test(ua) || !/Safari\//.test(ua) ? "safari" : "add";
}

/** From iOS 26 on Safari keeps its Share button behind "•••", unless somebody has changed that. */
export const shareIsInMenu = (ua: string) => Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) >= 26;

export function thisDevice(): PushDevice {
  if (typeof window === "undefined" || !(PUSH_OFFERED || wasSwitchedOn()) || IS_STATIC_BUNDLE || isNativeApp() || inAppWebView() || desktopBridge()) return "no";
  return pushDevice({
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    standalone: (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches,
    able: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  });
}

/** A phone or tablet our Android app is for. The app itself never gets here (`thisDevice`). */
export const isAndroid = () => /Android/i.test(navigator.userAgent);

/** Where notifications are switched back on differs: an iPhone or iPad has them in its own settings. */
export const isApple = () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
