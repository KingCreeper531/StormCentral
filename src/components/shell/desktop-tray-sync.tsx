"use client";

import { usePartOnlyIn } from "@/hooks/use-part-only-in";
import { desktopBridge } from "@/lib/native/desktop";
import { untilThere } from "@/lib/until-there";

const loadTray = untilThere(() => import("./desktop-tray").then((m) => m.DesktopTray));
const inDesktopApp = () => !!desktopBridge();

/** The desktop app's tray icon (./desktop-tray); nothing in a browser. */
export function DesktopTraySync() {
  const { Part: Tray } = usePartOnlyIn(inDesktopApp, loadTray);
  return Tray ? <Tray /> : null;
}
