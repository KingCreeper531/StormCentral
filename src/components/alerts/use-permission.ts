"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { nativePermission } from "@/lib/alerting/notify-native";
import { announcePermission, requestWebPermission, subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { desktopBridge } from "@/lib/native/desktop";
import { runnerPermission } from "@/lib/native/runner-bridge";
import { isNativeApp } from "@/lib/platform";
import { notifyMe } from "./notify-me";

export type Permission = NotificationPermission | "unsupported" | "unknown";
const noSubscribe = () => () => {};

/** Notification permission for this platform (Android: the background runner's). */
export function usePermission() {
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const [perm, setPerm] = useState<Permission>("unknown");
  useEffect(() => {
    let live = true;
    const read = async () => {
      const p = native ? await nativePermission(false).catch(() => runnerPermission(false).catch(() => "prompt")) : webPermission();
      if (live) setPerm(p === "granted" ? "granted" : p === "denied" ? "denied" : p === "unsupported" ? "unsupported" : "default");
    };
    void read();
    // Allowed or blocked later on, in the browser's own settings.
    const stop = subscribePermission(() => void read());
    return () => {
      live = false;
      stop();
    };
  }, [native]);
  const request = async (): Promise<Permission> => {
    // Android: Local Notifications' prompt (POST_NOTIFICATIONS); the background runner shares the permission.
    const p = native ? await nativePermission(true).catch(() => runnerPermission(true).catch(() => "denied")) : await requestWebPermission();
    const next: Permission = p === "granted" ? "granted" : p === "denied" ? "denied" : p === "unsupported" ? "unsupported" : "default";
    setPerm(next);
    announcePermission();
    return next;
  };
  return { native, perm, request };
}

/**
 * The switch "Notify me", as the settings and Daily's line have it. It follows the tap at once. Without permission it goes
 * back to off: left on, somebody would count on warnings that never come. `asked`: they pressed it, and the device's
 * question was closed or refused.
 */
export function useNotifySwitch({ perm, request }: Pick<ReturnType<typeof usePermission>, "perm" | "request">) {
  const [asked, setAsked] = useState(false);
  const setEnabled = async (on: boolean): Promise<boolean> => {
    notifyMe(on);
    setAsked(false);
    if (!on || perm === "granted" || (await request()) === "granted") return on;
    notifyMe(false);
    setAsked(true);
    return false;
  };
  return { asked, setEnabled };
}

/** The Linux app on a desktop that shows no tray icons (plain GNOME): closing the window quits it, and nothing is checked any more. */
export function useClosingQuits() {
  const [quits, setQuits] = useState(false);
  useEffect(() => {
    let live = true;
    void desktopBridge()?.getSettings().then((s) => live && setQuits(s.closeToTraySupported === false), () => {});
    return () => {
      live = false;
    };
  }, []);
  return quits;
}
