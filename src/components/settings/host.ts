import { desktopBridge } from "@/lib/native/desktop";
import { isNativeApp } from "@/lib/platform";

export type Host = "web" | "desktop" | "android";
export const hostSnapshot = (): Host => (desktopBridge() ? "desktop" : isNativeApp() ? "android" : "web");
