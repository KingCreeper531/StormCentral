import { reverseGeocode } from "@/lib/api/place-names";
import { isUsableFix, MIN_MOVE_KM } from "@/lib/device-position";
import { haversineKm } from "@/lib/geo";
import { isSameFix, NAMELESS } from "@/lib/nameless";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore, type AppLocation } from "@/store/app-store";

/** The place is shown without its town's name after this long. */
const NAME_WAIT_MS = 4_000;
/** And at most this often, so a drive doesn't refetch every few seconds. */
const MIN_INTERVAL_MS = 60_000;
/** Farther than this from the shown place, the shown place was wrong: fix it now. */
const CORRECTION_KM = 25;
/** A failed name lookup keeps the old name only within this distance of where it was given: a drive without names is many short hops. */
const KEEP_NAME_KM = 10;

/** How often one's own place notes that the phone is still there. */
const STILL_MS = 3_600_000;

/** What goes along with the phone: the place on the screen, or while that is another town, one's own (lib/alerting/my-place). */
function going(): AppLocation | null {
  const { location } = useAppStore.getState();
  const { home } = useAlertsStore.getState().settings;
  return location.source === "gps" ? location : home?.source === "gps" ? { name: home.name, lat: home.lat, lon: home.lon, source: "gps" } : null;
}
/** One's own follows the place on the screen by itself (components/alerts/keep-my-place). */
function go(to: AppLocation) {
  if (useAppStore.getState().location.source === "gps") useAppStore.getState().setLocation(to);
  else useAlertsStore.setState((s) => ({ settings: { ...s.settings, home: { ...to, at: Date.now(), ...(s.settings.home?.adopted && { adopted: true }) } } }));
}
function stillThere() {
  const { home } = useAlertsStore.getState().settings;
  if (home?.source === "gps" && Date.now() - home.at > STILL_MS) useAlertsStore.setState((s) => ({ settings: { ...s.settings, home: { ...home, at: Date.now() } } }));
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Watches the phone's position and moves the place with it, and one's own, until the function it gives back is called. */
export function followPhone(): () => void {
  let last = 0;
  let busy = false;
  let live = true;
  /** Where the shown name was given. */
  let named = going() ?? useAppStore.getState().location;
  const id = navigator.geolocation.watchPosition(
    async (pos) => {
      const { latitude: lat, longitude: lon } = pos.coords;
      const cur = going();
      const now = Date.now();
      if (busy || !cur || !isUsableFix(pos, now)) return;
      // Throttle small moves; a big jump (a stale place being corrected) goes through at once.
      const km = haversineKm(cur, { lat, lon });
      if (now - last < MIN_INTERVAL_MS && km < CORRECTION_KM) return;
      if (km < MIN_MOVE_KM) return stillThere();
      busy = true;
      last = now;
      // No signal for the name lookup: the old town's name is only right for a short hop.
      if (cur.name !== named.name) named = cur;
      const without = haversineKm(named, { lat, lon }) < KEEP_NAME_KM ? cur.name : NAMELESS;
      const naming = reverseGeocode(lat, lon, undefined, true).catch(() => without);
      // The place, and with it its warnings, doesn't wait long for a name: one that comes later follows.
      const name = await Promise.race([naming, new Promise<string>((r) => setTimeout(r, NAME_WAIT_MS, without))]);
      busy = false;
      // The user may have picked another place while the name was looked up.
      if (!live || !going()) return;
      const here = { lat: round(lat), lon: round(lon), name, source: "gps" as const };
      void naming.then((given) => given !== without && (named = { ...here, name: given }));
      go(here);
      void naming.then((late) => {
        const shown = going();
        if (late !== name && live && shown?.name === name && isSameFix(shown, here)) go({ ...shown, name: late });
      });
    },
    () => {
      /* permission revoked or no fix: keep the last known location */
    },
    { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
  );
  return () => {
    live = false;
    navigator.geolocation.clearWatch(id);
  };
}
