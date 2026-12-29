import { settled } from "@/lib/alerting/my-place";
import type { AlertSettings } from "@/lib/alerting/types";
import { choseTheirPlace, isExample } from "@/lib/first-visit";
import { useAlertsStore } from "@/store/alerts-store";
import { cleanLocation, useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

/**
 * Warnings were on before there was a place of one's own (lib/alerting/my-place): the town they were for as this visit began
 * becomes it, and the town on the screen stays watched as well. Nobody loses one, whatever link or search came since.
 */
export function adoptPlace() {
  const { settings } = useAlertsStore.getState();
  const began = cleanLocation(useAppStore.getState().began);
  if (!settings.enabled || !settings.watchCurrent || useMyPlaceStore.getState().follow != null) return;
  useMyPlaceStore.setState({ follow: true, ...(began && choseTheirPlace(began) && { home: { name: began.name, lat: began.lat, lon: began.lon, country: began.country, source: began.source, at: Date.now(), adopted: true } }) });
}

/** One's own place, once warnings are on: the one on the screen, unless there is one, or it's the example or (not `asked`) a link's. A phone's goes on with it. */
export function keepMyPlace(asked?: boolean) {
  const shown = useAppStore.getState().location;
  const home = settled({ settings: useAlertsStore.getState().settings, mine: useMyPlaceStore.getState(), shown, example: isExample(shown) }, Date.now(), asked);
  if (home) useMyPlaceStore.setState({ home });
}

/**
 * A change to the notification settings that may be the first to have any sent: for the place on the screen, and from then
 * on for that one alone. Who had them on before there was one keeps the town on the screen too (`adoptPlace`).
 */
export function changeAlerts(patch: Partial<AlertSettings>) {
  const { settings, setSettings } = useAlertsStore.getState();
  const first = !settings.enabled || !!patch.watchCurrent;
  if (first && useMyPlaceStore.getState().follow === undefined) useMyPlaceStore.setState({ follow: false });
  setSettings(patch);
  keepMyPlace(first);
}

/** The switch "Notify me". Off once, the example's warnings don't come back with the next ones (lib/first-visit `wasWatched`). */
export function notifyMe(enabled: boolean) {
  if (enabled) changeAlerts({ enabled });
  else useAlertsStore.getState().setSettings({ enabled });
  if (!enabled) useAppStore.setState({ exampleWatched: false });
}
