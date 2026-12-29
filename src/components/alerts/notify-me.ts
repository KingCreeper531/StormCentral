import { nobodyWarns } from "@/lib/abroad-words";
import { placesFor, settled } from "@/lib/alerting/my-place";
import type { AlertSettings } from "@/lib/alerting/types";
import { choseTheirPlace, isExample } from "@/lib/first-visit";
import { useUsOnly } from "@/lib/native/us-only";
import { outsideUs } from "@/lib/outside-us";
import { isSameSpot } from "@/lib/same-spot";
import { useAlertsStore } from "@/store/alerts-store";
import { cleanLocation, useAppStore, type AppLocation } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

/**
 * Warnings were on before there was a place of one's own (lib/alerting/my-place): the town they were for as this visit began
 * becomes it, and the town on the screen stays watched as well. Nobody loses one, whatever link or search came since.
 */
export function adoptPlace() {
  const { settings } = useAlertsStore.getState();
  const began = cleanLocation(useAppStore.getState().began);
  if (!settings.enabled || !settings.watchCurrent || useMyPlaceStore.getState().follow != null) return;
  useMyPlaceStore.setState({ follow: true, ...(began && choseTheirPlace(began) && !isSilent(began) && { home: { ...placeOf(began), at: Date.now(), adopted: true } }) });
}

const placeOf = ({ name, lat, lon, country, source }: AppLocation) => ({ name, lat, lon, ...(country && { country }), source });
/** Whether no notifications come for a place on this device: nobody whose warnings we have warns there, or only Canada does and this app's own checks don't ask it. */
export const noneCome = (p: { lat: number; lon: number }, usOnly = useUsOnly.getState().usOnly) => nobodyWarns(p) || (!!usOnly && outsideUs(p));
/** No notifications come for it: as one's own place it would leave somebody without any warnings, and unaware of it. The phone's own position comes back from such a trip by itself. */
export const isSilent = (p: { lat: number; lon: number; source: string }) => p.source !== "gps" && noneCome(p);

/** One's own place, once warnings are on: the one on the screen, unless there is one, or it's the example, silent or (not `asked`) a link's. A phone's goes on with it. */
export function keepMyPlace(asked?: boolean) {
  // At a border that's known only once the outline is there.
  if (isSilent(useMyPlaceStore.getState().home ?? { lat: 0, lon: 0, source: "gps" })) useMyPlaceStore.setState({ home: undefined });
  const shown = useAppStore.getState().location;
  const home = settled({ settings: useAlertsStore.getState().settings, mine: useMyPlaceStore.getState(), shown, example: isExample(shown), silent: isSilent(shown) }, Date.now(), asked);
  if (home) useMyPlaceStore.setState({ home });
}

/** One's own place goes along with the phone: nothing but a choice of their own ("Change") puts another in its stead, or back home nobody would be warned. */
export const goesAlong = (home: { source: string } | undefined) => home?.source === "gps";

/**
 * "Get warnings for Miami, FL": pressed there, that town is one's own from now on, whichever was before; beside a place
 * that goes along with the phone it's saved instead, if there's room. Gives back the way back, for when the browser's
 * question is refused.
 */
export function warnHere(): () => void {
  const { home } = useMyPlaceStore.getState();
  const { places, settings, setSettings, addPlace, removePlace } = useAlertsStore.getState();
  const { watchCurrent } = settings;
  /** Whether one's own place counts, as it was. */
  const back = () => void (!watchCurrent && setSettings({ watchCurrent }));
  if (goesAlong(home)) {
    const { location: at } = useAppStore.getState();
    if (isSameSpot(home!, at)) {
      if (!watchCurrent) changeAlerts({ watchCurrent: true });
      return back;
    }
    const added = places.some((p) => isSameSpot(p, at)) ? null : addPlace({ name: at.name, lat: at.lat, lon: at.lon, country: at.country });
    return () => void (added && removePlace(added.id));
  }
  useMyPlaceStore.setState({ home: { ...placeOf(useAppStore.getState().location), at: Date.now() } });
  if (!watchCurrent) changeAlerts({ watchCurrent: true });
  return () => {
    useMyPlaceStore.setState({ home });
    back();
  };
}

/** The places as the checks get them, right now: a page draws its own list only a moment after a press. */
export function placesNow() {
  const { settings, places: saved, rules } = useAlertsStore.getState();
  const { location: shown, exampleWatched } = useAppStore.getState();
  return placesFor({ shown, example: isExample(shown), exampleWatched, settings, mine: useMyPlaceStore.getState(), saved, rules });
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
