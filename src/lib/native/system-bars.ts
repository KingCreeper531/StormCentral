/**
 * The Android app draws edge to edge: the page lies behind the clock and the
 * navigation buttons (capacitor.config.ts, SystemBars). Their icons are light
 * or dark, never coloured, so they follow whatever the page draws there: a
 * white clock on the navy frame, a dark one on the pale sky. Capacitor 8's own
 * SystemBars plugin sets that at run time. Nothing here does anything on the web.
 */
import { isNativeApp } from "@/lib/platform";

/** SystemBars styles are named after the background: "DARK" = light icons, for a dark bar. */
export type BarStyle = "DARK" | "LIGHT";

/** Icons for a bar of this colour ("#rrggbb"): whichever of white and black reads better on it. */
export function barStyle(hex: string): BarStyle {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? "DARK" : "LIGHT";
}

/**
 * The styles for the two bars. An inset of 0 means the page isn't behind that
 * bar (older web views leave it to the window, whose background is the dark
 * frame colour in styles.xml), so its icons stay light.
 */
export function barStyles(top: string, bottom: string, insets: { top: number; bottom: number }): { status: BarStyle; navigation: BarStyle } {
  return { status: insets.top > 0 ? barStyle(top) : "DARK", navigation: insets.bottom > 0 ? barStyle(bottom) : "DARK" };
}

let probe: HTMLElement | null = null;
/** An unseen box as wide and tall as the bottom and top insets. */
function insetProbe(): HTMLElement {
  if (!probe?.isConnected) {
    probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;width:env(safe-area-inset-bottom,0px);height:env(safe-area-inset-top,0px)";
    document.documentElement.appendChild(probe);
  }
  return probe;
}

let last = "";
/** Android app only: set the clock's and the navigation buttons' icons for these bar colours. */
export function setSystemBars(top: string, bottom: string) {
  if (!isNativeApp()) return;
  const box = insetProbe().getBoundingClientRect();
  const { status, navigation } = barStyles(top, bottom, { top: box.height, bottom: box.width });
  const key = `${status}|${navigation}`;
  if (key === last) return;
  last = key;
  void (async () => {
    try {
      const { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } = await import("@capacitor/core");
      if (!Capacitor.isPluginAvailable("SystemBars")) return;
      const style = (s: BarStyle) => (s === "DARK" ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
      await SystemBars.setStyle({ style: style(status), bar: SystemBarType.StatusBar });
      await SystemBars.setStyle({ style: style(navigation), bar: SystemBarType.NavigationBar });
    } catch {
      last = ""; // the icons keep their last style; the next change tries again
    }
  })();
}

let watching = false;
/** Android reports the insets a moment after the page appears, and again when the phone turns. */
export function watchSystemBarInsets(onChange: () => void) {
  if (watching || !isNativeApp() || typeof ResizeObserver === "undefined") return;
  watching = true;
  new ResizeObserver(onChange).observe(insetProbe());
}
