import { create } from "zustand";
import { isNativeApp } from "@/lib/platform";
import { nativeAlerts, nativeAlertsAvailable } from "./storm-alerts";

/**
 * Whether this device's checks ask only the US: Android apps from before December 2026, whose status doesn't say
 * "canada". Null until that's known; in a browser it's known from the start, for there the page asks both.
 */
export const useUsOnly = create<{ usOnly: boolean | null }>(() => ({ usOnly: null }));

let asked = false;
/** Asks the app, once. */
export function askUsOnly() {
  if (asked) return;
  asked = true;
  const tell = (usOnly: boolean) => useUsOnly.setState({ usOnly });
  if (!isNativeApp()) tell(false);
  else if (!nativeAlertsAvailable()) tell(true);
  else nativeAlerts.status().then((s) => tell(!s.features?.includes("canada")), () => tell(true));
}
