import { firstOn, settled } from "@/lib/alerting/my-place";
import type { AlertSettings } from "@/lib/alerting/types";
import { isExample } from "@/lib/first-visit";
import { useAlertsStore } from "@/store/alerts-store";
import { cleanLocation, useAppStore } from "@/store/app-store";

/**
 * Warnings were on before there was a place of one's own (lib/alerting/my-place): the town they were for as this visit began
 * becomes it, and the town on the screen stays watched as well. Nobody loses one, whatever link or search came since.
 */
export function adoptPlace() {
  const { settings } = useAlertsStore.getState();
  const began = cleanLocation(useAppStore.getState().began);
  if (!settings.enabled || !settings.watchCurrent || settings.follow != null) return;
  useAlertsStore.setState({ settings: { ...settings, follow: true, ...(began && !isExample(began) && { home: { ...began, at: Date.now(), adopted: true as const } }) } });
}

/** One's own place, once warnings are on: the one on the screen now, unless there is one or it's only the example. A phone's goes on with it. */
export function keepMyPlace() {
  const { settings } = useAlertsStore.getState();
  const shown = useAppStore.getState().location;
  const next = settled({ settings, shown, example: isExample(shown) }, Date.now());
  if (next) useAlertsStore.setState({ settings: { ...settings, home: next } });
}

/** A change to the notification settings that may be the first to have any sent: for the place on the screen, and from then on for that one. */
export function changeAlerts(patch: Partial<AlertSettings>) {
  const { settings, setSettings } = useAlertsStore.getState();
  setSettings({ ...((patch.watchCurrent || !settings.enabled) && firstOn(settings)), ...patch });
  keepMyPlace();
}

/** The switch "Notify me". Off once, the example's warnings don't come back with the next ones (lib/first-visit `wasWatched`). */
export function notifyMe(enabled: boolean) {
  if (enabled) changeAlerts({ enabled });
  else useAlertsStore.getState().setSettings({ enabled });
  if (!enabled) useAppStore.setState({ exampleWatched: false });
}
