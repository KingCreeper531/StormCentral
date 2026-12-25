import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";

/** The switch "Notify me". Off once, the example's warnings don't come back with the next ones (lib/first-visit `wasWatched`). */
export function notifyMe(enabled: boolean) {
  useAlertsStore.getState().setSettings({ enabled });
  if (!enabled) useAppStore.setState({ exampleWatched: false });
}
