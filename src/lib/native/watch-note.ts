/**
 * What the page leaves in its storage for the desktop app's watcher (native/desktop/watch.ts), which looks for warnings
 * while the window is closed to the tray and the page is put away. An app only puts away a page that has left this.
 */
import type { WatchConfig } from "../alerting/types";
import type { CanadaLang } from "../canada-details";
import type { ForecastSourceId } from "../forecast-source-ids";
import type { TempUnit } from "../weather/units";
import type { AppLocation } from "@/store/app-store";

export const WATCH_NOTE_KEY = "stormcentral:alerts:watching";

export interface WatchNote {
  v: 1;
  /** What to look for; null with notifications off. */
  watch: WatchConfig | null;
  canadaLang: CanadaLang;
  /** For the tray icon. */
  tray: { place: AppLocation; example: boolean; unit: TempUnit; h24: boolean; source: ForecastSourceId; googleKey: string };
  lang: "en" | "es";
  /** The page shows its notifications through the app (desktop.ts: AppNotifications), so the watcher can change them and take them down. Without that the page stays. */
  appTells: boolean;
  /** The place moves with the computer (My location, Follow me as I move): an app that can't look where that is keeps the page. */
  follows: boolean;
  /** For a custom alert about the bite index: how far around gauges count, and those picked. */
  gauges: { radiusKm: number; picks: { id: string; lat: number; lon: number }[] };
}
