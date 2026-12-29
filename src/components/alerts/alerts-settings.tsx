"use client";

import { useQuery } from "@tanstack/react-query";
import { BatteryCharging, Bell, MapPin, Plus, Search, Settings2, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { searchPlaces } from "@/lib/api/open-meteo-more";
import { describeRule, formatThreshold, fromDisplay, METRICS, metricDef, retype, ruleReach, toDisplay, unitLabel, type MetricDef, type MetricGroup } from "@/lib/alerting/metrics";
import { nobodyWarns } from "@/lib/abroad-words";
import { canadaLate, lastCanadaCheck, looksCanadian, type CanadaCheck } from "@/lib/alerting/canada-check";
import { nativePermission, showNativeNotification } from "@/lib/alerting/notify-native";
import { announcePermission, requestWebPermission, showWebNotification, subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { ALERT_CATEGORIES, CURRENT_PLACE_ID, DEFAULT_BRIEFING, DEFAULT_LIGHTNING, DEFAULT_RAIN, DEFAULT_SPOTTER, RAIN_LEAD_CHOICES, type AlertRule, type AlertSettings, type RuleMetric, type RuleOp, type SavedPlace } from "@/lib/alerting/types";
import { CANADA_LICENCE, canadaLangOf } from "@/lib/canada-details";
import { homePlace, watchedPlaces } from "@/lib/alerting/watch";
import { isExample } from "@/lib/first-visit";
import type { Translator } from "@/lib/i18n/core";
import { deviceLangs } from "@/lib/i18n/lang";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { nativeAlerts, nativeAlertsAvailable, type NativeAlertsStatus } from "@/lib/native/storm-alerts";
import { runnerPermission } from "@/lib/native/runner-bridge";
import { COMMUNITY_ENABLED, isNativeApp } from "@/lib/platform";
import { isSameSpot } from "@/lib/same-spot";
import { agoInText, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatters, MPH_TO_MS, type UnitPrefs } from "@/lib/weather/units";
import { useFocusAfter } from "@/hooks/use-focus-after";
import { useOutlineHere } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { useSession } from "@/hooks/queries";
import { useSyncOn } from "@/hooks/use-sync-on";
import { MAX_PLACES, MAX_RULES, useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { LayerPart } from "../map/layers/layer-part";
import { PlaceCredit } from "../ui/place-credit";
import { Button, IconButton } from "../ui/button";
import { Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import { Toggle } from "../ui/toggle";
import { Section, Sections } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { SignInNote } from "../ui/sign-in-note";
import { Told } from "../ui/told";
import { trueTime } from "@/lib/feeds/true-time";
import { LiveHere } from "../shell/live-here";
import { NeedsPlace, useExampleWatched, useWatchesNowhere } from "../shell/needs-place";
import { usePlaceName } from "../shell/place-header";
import { RecentWarnings } from "./recent-warnings";
import { ClosedWarnings } from "./closed-warnings";
import { notifyMe } from "./notify-me";
import { FastWarnings } from "./fast-warnings";
import { NightAlarm } from "./night-alarm";

const INPUT =
  "h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11";
const WINDOWS = [6, 12, 24, 48] as const;
const GROUPS: MetricGroup[] = ["Daily", "UAV pilot", "Angler", "Air quality"];
const noSubscribe = () => () => {};

/** Only loaded when someone opens it. */
const practiceHost = () => import("./practice-host").then((m) => m.default);

type Permission = NotificationPermission | "unsupported" | "unknown";

/** The places the settings on screen are about: the selected location as the checks know it (the example's only for whom its warnings go on), and the saved ones. */
function useWatching() {
  const settings = useAlertsStore((s) => s.settings);
  const saved = useAlertsStore((s) => s.places);
  const { lat, lon, country, source } = useAppStore((s) => s.location);
  const watched = useExampleWatched();
  const example = isExample({ source }) && !watched;
  const name = usePlaceName();
  const all = { settings, places: example ? saved : [{ id: CURRENT_PLACE_ID, name, lat, lon, country }, ...saved] };
  return { here: { name, lat, lon }, example, saved, watched: watchedPlaces(all), home: homePlace(all) };
}

type Notifications = ReturnType<typeof usePermission>;

/** Notification permission for this platform (Android: the background runner's). */
function usePermission() {
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const [perm, setPerm] = useState<Permission>("unknown");
  useEffect(() => {
    let live = true;
    const read = async () => {
      const p = native ? await nativePermission(false).catch(() => runnerPermission(false).catch(() => "prompt")) : webPermission();
      if (live) setPerm(p === "granted" ? "granted" : p === "denied" ? "denied" : p === "unsupported" ? "unsupported" : "default");
    };
    void read();
    // Allowed or blocked later on, in the browser's own settings.
    const stop = subscribePermission(() => void read());
    return () => {
      live = false;
      stop();
    };
  }, [native]);
  const request = async (): Promise<Permission> => {
    // Android: Local Notifications' prompt (POST_NOTIFICATIONS); the background runner shares the permission.
    const p = native ? await nativePermission(true).catch(() => runnerPermission(true).catch(() => "denied")) : await requestWebPermission();
    const next: Permission = p === "granted" ? "granted" : p === "denied" ? "denied" : p === "unsupported" ? "unsupported" : "default";
    setPerm(next);
    announcePermission();
    return next;
  };
  return { native, perm, request };
}

type LastCheckText = typeof import("@/lib/native/last-check").lastCheckText;

/** Android 0.4.3+: what the native checker last did, and whether anything is in its way. */
function useNativeStatus() {
  const available = useSyncExternalStore(noSubscribe, nativeAlertsAvailable, () => false);
  const [status, setStatus] = useState<(NativeAlertsStatus & { say?: LastCheckText }) | null>(null);
  const read = useCallback(() => {
    // Its words only here, where the app is: without them (no connection) it says when it ran, not what it found.
    const words = import("@/lib/native/last-check").then((m) => m.lastCheckText, () => undefined);
    void Promise.all([nativeAlerts.status(), words]).then(([now, say]) => setStatus({ ...now, say }), () => {});
  }, []);
  useEffect(() => {
    if (!available) return;
    read();
    const t = setInterval(read, 15_000);
    document.addEventListener("visibilitychange", read);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", read);
    };
  }, [available, read]);
  return { available, status, read };
}

export function NativeStatus({ status }: { status: NativeAlertsStatus & { say?: LastCheckText } }) {
  const now = useNow(15_000);
  const t = useT();
  const result = status.say?.(status, t);
  const ago = status.lastRun ? timeAgo(trueTime(status.lastRun), now, t) : "";
  return (
    <div className="mt-3 space-y-2 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5 note">
      <p>
        <span className="font-medium text-ink">{t("Background checks:")}</span>{" "}
        {status.lastRun
          ? result
            ? t("last ran {time} ({result}).", { time: ago, result })
            : t("last ran {time}.", { time: ago })
          : t("waiting for the first run (needs a network connection).")}
      </p>
      {!status.allowed && <p className="text-nogo">{t("Android is blocking Storm Central's notifications. Turn them on in notification settings.")}</p>}
      {!status.batteryUnrestricted && (
        <p>
          {t("Battery optimization can delay checks by an hour or more on some phones. Allow Storm Central to run in the background so warnings arrive on time.")}
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-0.5">
        {!status.batteryUnrestricted && (
          <Button size="sm" onClick={() => void nativeAlerts.requestBatteryExemption().catch(() => {})}>
            <BatteryCharging className="size-4" aria-hidden />
            {t("Allow background activity")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => void nativeAlerts.openNotificationSettings().catch(() => {})}>
          <Settings2 className="size-4" aria-hidden />
          {t("Notification settings")}
        </Button>
      </div>
    </div>
  );
}

/** The Linux app on a desktop that shows no tray icons (plain GNOME): closing the window quits it, and nothing is checked any more. */
function useClosingQuits() {
  const [quits, setQuits] = useState(false);
  useEffect(() => {
    let live = true;
    void desktopBridge()?.getSettings().then((s) => live && setQuits(s.closeToTraySupported === false), () => {});
    return () => {
      live = false;
    };
  }, []);
  return quits;
}

/** Windows is set to block the desktop app's notifications: a page hears that they were shown, only the app knows better. Asked again when somebody comes back from the setting. */
function BlockedByWindows() {
  const t = useT();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let live = true;
    const ask = () => void desktopBridge()?.getSettings().then((s) => live && setBlocked(s.notificationsBlocked === true), () => {});
    ask();
    window.addEventListener("focus", ask);
    return () => {
      live = false;
      window.removeEventListener("focus", ask);
    };
  }, []);
  if (!blocked) return null;
  return (
    <div role="status" className="py-2.5">
      <p className="text-sm text-nogo">{t("Windows is set to block Storm Central's notifications, so warnings can't reach you when the app is hidden.")}</p>
      <Button size="sm" className="mt-2" onClick={() => desktopBridge()?.openNotificationSetting?.()}>
        <Settings2 className="size-4" aria-hidden />
        {t("Notification settings")}
      </Button>
    </div>
  );
}

/** For places in Canada: the language to read its warnings in, and whether its list is coming. Of Android's own checks NativeStatus says that. */
function CanadaPart({ watched, native }: { watched: readonly SavedPlace[]; native: boolean }) {
  const t = useT();
  const { canadaLang, enabled } = useAlertsStore((s) => s.settings);
  const setSettings = useAlertsStore((s) => s.setSettings);
  const now = useNow(15_000);
  // Written by the tab that does the checking.
  const [check, setCheck] = useState<CanadaCheck | null>(null);
  useEffect(() => {
    const read = () => setCheck(lastCanadaCheck());
    read();
    const timer = setInterval(read, 15_000);
    return () => clearInterval(timer);
  }, []);
  useOutlineHere(); // a border town is known once it's there
  if (!watched.some(looksCanadian)) return null;
  const late = check && canadaLate(check);
  return (
    <div className="mt-3">
      <p className="note mb-1.5">{t("Canada's warnings in")}</p>
      <Segmented
        ariaLabel={t("Canada's warnings in")}
        stretch
        value={canadaLangOf(canadaLang, deviceLangs())}
        onChange={(next) => setSettings({ canadaLang: next })}
        options={[
          { value: "en", label: "English" },
          { value: "fr", label: "Français" },
        ]}
      />
      <p className="note mt-1.5">{t("For notifications and a warning's full text. The rest of the app stays as it is.")}</p>
      {!native && enabled && check && (
        <p role="status" className={cn("note mt-2", late && "font-medium text-ink")}>
          {late
            ? check.asOf == null
              ? t("Canada's warnings couldn't be checked. No notification doesn't mean no warning.")
              : t("Canada's warnings couldn't be checked: the last list is from {ago}. No notification doesn't mean no warning.", { ago: agoInText(check.asOf, now, t) })
            : t("Canada's warnings last checked: {ago}.", { ago: agoInText(check.asOf!, now, t) })}
        </p>
      )}
      <p className="note mt-2">
        {t("Data source: Environment and Climate Change Canada.")}{" "}
        <a href={CANADA_LICENCE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {t("Its license")}
        </a>
      </p>
    </div>
  );
}

function NotificationsPanel({ notifications: { native, perm, request } }: { notifications: Notifications }) {
  const settings = useAlertsStore((s) => s.settings);
  const setSettings = useAlertsStore((s) => s.setSettings);
  const addPlace = useAlertsStore((s) => s.addPlace);
  const { here, example, watched, saved } = useWatching();
  const nowhere = useWatchesNowhere();
  const exampleWatched = useExampleWatched();
  // A custom alert brings its own place.
  const hasRules = useAlertsStore((s) => s.settings.custom !== false && s.rules.some((r) => r.enabled && !(example && r.placeId === CURRENT_PLACE_ID)));
  const nativeChecks = useNativeStatus();
  // Android asks Canada itself since December 2026.
  const canada = !native || !!nativeChecks.status?.features?.includes("canada");
  const closingQuits = useClosingQuits();
  const [tested, setTested] = useState<"no" | "sent" | "failed">("no");
  const t = useT();

  /** They pressed it, and the device's question was closed or refused. */
  const [asked, setAsked] = useState(false);
  // The switch follows the tap at once. Without permission it goes back to off and says why: left on, somebody would
  // count on warnings that never come.
  const setEnabled = async (on: boolean) => {
    notifyMe(on);
    setAsked(false);
    if (!on || perm === "granted" || (await request()) === "granted") return;
    notifyMe(false);
    setAsked(true);
  };
  const test = async () => {
    if (perm !== "granted" && (await request()) !== "granted") return;
    const n = { id: 1, title: "Storm Central", body: t("Notifications are working. Warnings for your places will look like this."), kind: "test" as const };
    try {
      // Android 0.4.3+: through the same native path real alerts use.
      if (nativeChecks.available) setTested((await nativeAlerts.test()).shown ? "sent" : "failed");
      else {
        const shown = native ? (await showNativeNotification(n), true) : await showWebNotification(n);
        setTested(shown ? "sent" : "failed");
      }
    } catch {
      setTested("failed");
    }
  };

  // Why nothing would be shown, whatever is switched on.
  const refused =
    perm === "denied"
      ? t("Notifications are blocked. Allow them for Storm Central in your browser or system settings.")
      : perm === "unsupported"
        ? t("This browser can't show notifications.")
        : perm === "default" && !asked
          ? t("Allow notifications when your device asks, or tap Send a test notification.")
          : asked && perm !== "granted"
            ? t("Off, because notifications weren't allowed. Press the switch again and choose Allow.")
            : null;
  // Blocked since in the browser's or the phone's settings: off too, for nothing comes. What they chose stays, for when it's allowed again.
  const barred = perm === "denied" || perm === "unsupported";
  const unwatched = watched.length === 0;
  useOutlineHere(); // a border town is known once it's there
  const unwarned = watched.filter(nobodyWarns);
  const nothing = !unwatched || hasRules ? null : nowhere ? t("Waiting for a place to watch") : t("No place is being watched: turn on Watch my selected location, or save a place.");
  const status = !settings.enabled
    ? t("Nothing is checked while Notify me is off.")
    : refused || nothing
      ? null
      : native
        ? t("Checked about every 15 minutes, even when the app is closed.")
        : closingQuits
          ? t("While Storm Central is open, warnings are checked every 2 minutes, custom alerts every 30 and the rest every 5.")
          : t(
              "While Storm Central is open, warnings are checked every 2 minutes, custom alerts every 30 and the rest every 5 (installed on a computer, the app can keep checking from the tray).",
            );

  return (
    <Section title={t("Notifications")} subtitle={t("Warnings for your places, and your custom alerts")}>
      <div className="divide-y divide-line">
        <Toggle label={t("Notify me")} checked={settings.enabled && !barred} onChange={(on) => void setEnabled(on)} waiting={refused ?? nothing} why={(barred || asked) && refused} />
        <BlockedByWindows />
        {(nowhere || (exampleWatched && settings.enabled && settings.watchCurrent)) && (
          <div className="py-2.5" role="status">
            <NeedsPlace className="text-sm" />
            <LiveHere className="mt-1.5 text-left" />
          </div>
        )}
        {/* First a place, then how it stays watched. */}
        {settings.enabled && closingQuits && !nowhere && (
          <p className="note py-2.5">{t("Keep the window open: this desktop shows no tray icons, so closing it quits Storm Central, and no warnings are checked.")}</p>
        )}
        <div>
          <Toggle label={t("Watch my selected location")} checked={settings.watchCurrent} onChange={(watchCurrent) => setSettings({ watchCurrent })} waiting={example && !nowhere ? t("Waiting for a place to watch") : null} />
          {unwatched && !nowhere && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <p className="note">{t("No place is being watched now.")}</p>
              <Button size="sm" onClick={() => addPlace(useAppStore.getState().location)}>
                <Plus className="size-4" aria-hidden />
                {t("Save {name}", { name: here.name })}
              </Button>
            </div>
          )}
        </div>
      </div>
      <p className="note mt-2">
        {native && !canada
          ? t("Notifications go by the U.S. National Weather Service. For places outside the U.S. and its territories none come: no notification doesn't mean no warning there.")
          : t("Notifications go by the U.S. National Weather Service and, in Canada, by Environment Canada. For places elsewhere none come: no notification doesn't mean no warning there.")}
      </p>
      {canada && <CanadaPart watched={watched} native={native} />}
      <div className="mt-3">
        {unwarned.length > 0 && <p className="note mb-3 text-ink">{t("No notifications come for {places}, whatever is switched on below.", { places: namesOf(unwarned, t.locale) })}</p>}
        <p className="note mb-1.5">{t("Which alerts: warnings only, or warnings plus watches and advisories")}</p>
        <Segmented
          ariaLabel={t("Which alerts")}
          stretch
          value={settings.level}
          onChange={(level) => setSettings({ level })}
          options={[
            { value: "warnings", label: t("Warnings") },
            { value: "all", label: t("+ Watches") },
          ]}
        />
      </div>
      <div className="mt-4">
        <p className="note mb-1">{settings.enabled ? t("Notify me about") : t("Notify me about (used once Notify me is on)")}</p>
        <div className="divide-y divide-line">
          {ALERT_CATEGORIES.map((c) => (
            <Toggle
              key={c.id}
              label={t(c.label)}
              checked={settings.categories?.[c.id] !== false}
              onChange={(on) => setSettings({ categories: { ...settings.categories, [c.id]: on } })}
            />
          ))}
          <Toggle label={t("My custom alerts")} checked={settings.custom !== false} onChange={(custom) => setSettings({ custom })} />
        </div>
      </div>
      {status && <p className="mt-3 note">{status}</p>}
      <Button size="sm" className="mt-3" onClick={() => void test()} disabled={perm === "unsupported" || perm === "denied"}>
        <Bell className="size-4" aria-hidden />
        {tested === "sent" ? t("Sent") : t("Send a test notification")}
      </Button>
      <div role="status">{tested === "failed" && <p className="mt-2 text-[0.84375rem] text-nogo">{t("Couldn't show a notification. Check that Storm Central's notifications are allowed in your phone's settings.")}</p>}</div>
      <p className="mt-3 note">
        <span className="font-medium text-ink">{t("Sound")}</span>{" "}
        {native ? t("is set in your phone's notification settings, for each kind of Storm Central's notifications.") : t("is up to your browser and your device: look for it in their notification settings.")}
      </p>
      {nativeChecks.available && nativeChecks.status && settings.enabled && <NativeStatus status={nativeChecks.status} />}
      {nativeChecks.status?.push && settings.enabled && <FastWarnings push={nativeChecks.status.push} refresh={nativeChecks.read} />}
      {nativeChecks.status?.night && (
        <NightAlarm
          night={nativeChecks.status.night}
          fast={nativeChecks.status.push?.state === "ready"}
          settings={settings}
          places={saved.map((p) => p.name)}
          here={example || exampleWatched ? null : here.name}
          onNotify={() => void setEnabled(true)}
          onSettings={setSettings}
          onSave={() => (example || exampleWatched ? useAppStore.getState().setPaletteOpen(true) : addPlace(useAppStore.getState().location))}
          refresh={nativeChecks.read}
        />
      )}
      <ClosedWarnings />
    </Section>
  );
}

/** Distance choices in the person's units, stored in km. */
function distanceOptions(imperial: boolean, km: readonly number[]) {
  return km.map((k) => ({ value: String(k), label: imperial ? `${Math.round(k / 1.609)}\u00a0mi` : `${k}\u00a0km` }));
}

const SELECT =
  "h-9 min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-sm text-ink outline-none focus:border-accent disabled:opacity-40 pointer-coarse:h-11";

/** The switches another one can turn on with it (store/alerts-store `alertNeeds`). */
const NEEDED = [
  { isOn: (s: AlertSettings) => s.enabled, label: "Notify me" },
  { isOn: (s: AlertSettings) => s.watchCurrent, label: "Watch my selected location" },
  { isOn: (s: AlertSettings) => s.custom !== false, label: "My custom alerts" },
];
type Needed = (typeof NEEDED)[number];
const switchedOnBy = (was: AlertSettings, now: AlertSettings) => NEEDED.filter((x) => x.isOn(now) && !x.isOn(was));
/** "Also turned on: Notify me", as long as it's still on. */
function alsoOn(by: Needed[], now: AlertSettings, t: Translator): string | null {
  const names = by.filter((x) => x.isOn(now)).map((x) => t(x.label));
  return names.length ? t("Also turned on: {what}", { what: names.join(", ") }) : null;
}

/** Why a notification that's switched on isn't being sent now, or null. */
function useHold({ perm }: Notifications): string | null {
  const settings = useAlertsStore((s) => s.settings);
  const t = useT();
  if (!settings.enabled) return t("Waiting for Notify me");
  if (perm === "denied" || perm === "unsupported") return t("Notifications are blocked");
  if (perm === "default") return t("Waiting for you to allow notifications");
  return null;
}

/** One more notification: its choices and its switch, with what it waits for (and what it switched on with it, `also`) under its text. */
function OptionRow({ label, hint, on, onChange, waiting, blocked, also, children }: { label: string; hint: React.ReactNode; on: boolean; onChange: (on: boolean) => void; waiting?: string | null; /** Can't be used here; the hint says why. */ blocked?: boolean; also?: string | null; children?: React.ReactNode }) {
  const id = useId();
  const notes = on ? [also, waiting].filter(Boolean) : [];
  return (
    <div data-row className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm text-ink">{label}</p>
        <p className="note">{hint}</p>
        <div id={id} role="status" className="note text-ink">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      </div>
      <div className="ml-auto flex max-w-full items-center gap-2">
        {children}
        <Toggle hideLabel label={label} checked={on} onChange={onChange} waiting={waiting} blocked={blocked} noteId={id} />
      </div>
    </div>
  );
}

const namesOf = (places: readonly SavedPlace[], locale: string) => new Intl.ListFormat(locale).format([...new Set(places.map((p) => p.name))]);

/** Those of the places that no US radar reaches, whose storms we follow. None until the list of radars is here. */
function useNoRadar(places: readonly SavedPlace[]): readonly SavedPlace[] {
  const [sites, setSites] = useState<typeof import("@/lib/radar/site-utils") | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/radar/site-utils").then((m) => live && setSites(m), () => {});
    return () => void (live = false);
  }, []);
  return sites ? places.filter((p) => sites.nearestSites(p)[0]!.distanceKm > RADAR_REACH_KM) : [];
}
/** As far as a radar's picture goes (lib/radar/areas `REACH_KM`). */
const RADAR_REACH_KM = 460;

/** Rain, storms, the morning briefing, lightning, and what happens on the spotter network. */
function MoreAlertsPanel({ notifications }: { notifications: Notifications }) {
  const settings = useAlertsStore((s) => s.settings);
  const change = useAlertsStore((s) => s.setSettings);
  const { here, example, watched, home } = useWatching();
  const noRadar = useNoRadar(watched);
  const hold = useHold(notifications);
  const imperial = useAppStore((s) => s.units.distance) === "mi";
  const [also, setAlso] = useState<{ id: string; on: Needed[] } | null>(null);
  const briefing = settings.briefing ?? DEFAULT_BRIEFING;
  const lightning = settings.lightning ?? DEFAULT_LIGHTNING;
  const spotter = settings.spotter ?? DEFAULT_SPOTTER;
  const rain = settings.rain ?? DEFAULT_RAIN;
  const storms = settings.storms ?? { enabled: false };
  const activity = settings.activity ?? { enabled: false };
  const signedOut = useSession().data === null;
  const t = useT();

  /** For a row: its switch, and what that waits for. `patch` is the setting with the switch on or off. */
  const row = (id: string, on: boolean, patch: (on: boolean) => Partial<AlertSettings>, needsPlace = true) => ({
    on,
    onChange: (next: boolean) => {
      change(patch(next));
      setAlso(next ? { id, on: switchedOnBy(settings, useAlertsStore.getState().settings) } : null);
      if (next && notifications.perm !== "granted") void notifications.request();
    },
    waiting: hold ?? (needsPlace && !watched.length ? t("Waiting for a place to watch") : null),
    also: also?.id === id ? alsoOn(also.on, settings, t) : null,
  });
  const place = home?.name ?? (example ? t("your place") : here.name);
  return (
    <Section title={t("More notifications")} subtitle={t("For your watched places")}>
      <div className="divide-y divide-line">
        <OptionRow
          label={t("Rain starting soon")}
          hint={t("When rain or snow is about to start at {place}, once per spell (15-minute forecast)", { place })}
          {...row("rain", rain.enabled, (enabled) => ({ rain: { ...rain, enabled } }))}
        >
          <select
            aria-label={t("How far ahead")}
            value={String(rain.leadMin)}
            disabled={!rain.enabled}
            onChange={(e) => change({ rain: { ...rain, leadMin: Number(e.target.value) } })}
            className={SELECT}
          >
            {RAIN_LEAD_CHOICES.map((m) => (
              <option key={m} value={m}>
                {m === 60 ? t("Up to 1 hour ahead") : t("Up to {n} min ahead", { n: m })}
              </option>
            ))}
          </select>
        </OptionRow>
        <OptionRow
          label={t("Storms heading your way")}
          hint={
            <>
              {t("A strong storm on radar (hail, rotation or heavy core) due to reach a watched place within the hour, with its arrival time. In mild weather, one that looks like only rain isn't told, so a storm can be missed.")}
              {noRadar.length > 0 && <span className="block text-ink">{t("None come for {places}: no US radar reaches there.", { places: namesOf(noRadar, t.locale) })}</span>}
            </>
          }
          {...row("storms", storms.enabled, (enabled) => ({ storms: { enabled } }))}
        />
        <OptionRow
          label={t("Morning briefing")}
          hint={t("Today's high and low, rain chance and anything notable at {place}, once a day", { place })}
          {...row("briefing", briefing.enabled, (enabled) => ({ briefing: { ...briefing, enabled } }))}
        >
          <input
            type="time"
            aria-label={t("Briefing time")}
            value={briefing.time}
            disabled={!briefing.enabled}
            onChange={(e) => e.target.value && change({ briefing: { ...briefing, time: e.target.value } })}
            className={SELECT}
          />
        </OptionRow>
        <OptionRow
          label={t("Lightning nearby")}
          hint={t("Strikes in the last 15 minutes (NOAA), at most every 45 minutes per place")}
          {...row("lightning", lightning.enabled, (enabled) => ({ lightning: { ...lightning, enabled } }))}
        >
          <select
            aria-label={t("Lightning distance")}
            value={String(lightning.radiusKm)}
            disabled={!lightning.enabled}
            onChange={(e) => change({ lightning: { ...lightning, radiusKm: Number(e.target.value) } })}
            className={SELECT}
          >
            {distanceOptions(imperial, [8, 16, 32, 48]).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </OptionRow>
        {COMMUNITY_ENABLED && (
          <OptionRow
            label={t("Nearby spotter reports")}
            hint={t("Tornado, hail, wind damage, flooding or other serious reports from the last hour")}
            {...row("spotter", spotter.enabled, (enabled) => ({ spotter: { ...spotter, enabled } }))}
          >
            <select
              aria-label={t("Spotter report distance")}
              value={String(spotter.radiusKm)}
              disabled={!spotter.enabled}
              onChange={(e) => change({ spotter: { ...spotter, radiusKm: Number(e.target.value) } })}
              className={SELECT}
            >
              {distanceOptions(imperial, [16, 40, 80, 160]).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </OptionRow>
        )}
        {COMMUNITY_ENABLED && (
          <OptionRow
            label={t("Activity on your reports")}
            hint={signedOut ? <SignInNote next="/alerts">{t("For your own reports on the spotter network.")}</SignInNote> : t("When someone confirms or comments on a report you posted")}
            {...row("activity", activity.enabled, (enabled) => ({ activity: { enabled } }), false)}
            blocked={signedOut}
          />
        )}
      </div>
    </Section>
  );
}

function PlacesPanel() {
  const box = useRef<HTMLElement>(null);
  const focusOn = useFocusAfter(box);
  /** The last place added or removed, for screen readers. */
  const [done, setDone] = useState<string | null>(null);
  const places = useAlertsStore((s) => s.places);
  const addPlace = useAlertsStore((s) => s.addPlace);
  const removePlace = useAlertsStore((s) => s.removePlace);
  const location = useAppStore((s) => s.location);
  const setLocation = useAppStore((s) => s.setLocation);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const t = useT();
  useEffect(() => {
    const timer = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);
  // The order goes by the place on the screen.
  const near = useAppStore((s) => `${Math.round(s.location.lat)},${Math.round(s.location.lon)}`);
  const results = useQuery({ queryKey: ["place-search", term, near], queryFn: ({ signal }) => searchPlaces(term, signal, useAppStore.getState().location), enabled: term.length >= 2, staleTime: 60_000 });
  const full = places.length >= MAX_PLACES;
  useOutlineHere(); // a border town is known once it's there
  const savedHere = places.some((p) => isSameSpot(p, location));
  // What the search found, else what was just done.
  const matches = term.length < 2 || !results.data ? null : results.data.length ? t.plural(results.data.length, "{n} place found", "{n} places found") : t("No places match “{term}”.", { term });
  const add = (e: React.MouseEvent, p: Omit<SavedPlace, "id">) => {
    const saved = addPlace(p);
    if (!saved) return;
    setDone(t("{name} is saved", { name: saved.name }));
    focusOn(e, `[data-place="${saved.id}"] > button`);
  };
  const remove = (e: React.MouseEvent, i: number) => {
    const p = places[i]!;
    removePlace(p.id);
    setDone(t("{name} was removed", { name: p.name }));
    const next = places[i + 1] ?? places[i - 1];
    focusOn(e, next ? `[data-place="${next.id}"] > button:last-of-type` : "[data-none]");
  };

  return (
    <Section
      ref={box}
      title={t("Saved places")}
      subtitle={t("Up to {n} places", { n: MAX_PLACES })}
      action={
        <Button size="sm" variant="ghost" onClick={(e) => add(e, { name: location.name, lat: location.lat, lon: location.lon, country: location.country })} disabled={full || savedHere}>
          <Plus className="size-4" aria-hidden />
          {savedHere ? t("Saved") : t("Save current")}
        </Button>
      }
    >
      <Told>{q ? matches : done}</Told>
      {places.length === 0 ? (
        <div data-none tabIndex={-1} className="outline-none">
          <EmptyState title={t("No saved places")}>{t("Save home, work or the cabin to get warnings for them wherever you are.")}</EmptyState>
        </div>
      ) : (
        <ul className="-mx-1 divide-y divide-line">
          {places.map((p, i) => (
            <li key={p.id} data-place={p.id} className="flex flex-wrap items-center gap-x-2 px-1 py-1.5">
              <MapPin className="size-4 shrink-0 text-ink-2" aria-hidden />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-sm text-ink hover:underline"
                onClick={() => setLocation({ lat: p.lat, lon: p.lon, name: p.name, country: p.country, source: "search" })}
                title={t("Show this place")}
              >
                {p.name}
              </button>
              <IconButton label={t("Remove {name}", { name: p.name })} size="sm" onClick={(e) => remove(e, i)}>
                <Trash2 className="size-4" aria-hidden />
              </IconButton>
              {nobodyWarns(p) ? <p className="note basis-full pl-6">{t("No notifications come for this place: only warnings of the US and Canada bring them.")}</p> : <RecentWarnings place={p} />}
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="mt-3">
          <label htmlFor="place-search" className="note mb-1.5 block">
            {t("Add a place")}
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2" aria-hidden />
            <input
              id="place-search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setDone(null);
              }}
              placeholder={t("Search a city or town")}
              className={`${INPUT} pl-9`}
              autoComplete="off"
            />
          </div>
          {term.length >= 2 && (
            <ul className="mt-1 divide-y divide-line rounded-[var(--radius-control)] border border-line">
              {results.isLoading && (
                <li className="p-2">
                  <Skeleton className="h-5 w-40" />
                </li>
              )}
              {results.data?.length === 0 && <li className="px-3 py-2 note">{t("No places match “{term}”.", { term })}</li>}
              {results.data?.map((r) => {
                const name = [r.name, r.countryCode === "US" ? r.region : r.country].filter(Boolean).join(", ");
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center gap-2 px-3 text-left text-sm text-ink hover:bg-surface-2 pointer-coarse:min-h-11"
                      onClick={(e) => {
                        add(e, { name, lat: r.lat, lon: r.lon, country: r.countryCode });
                        setQ("");
                      }}
                    >
                      <Plus className="size-4 shrink-0 text-ink-2" aria-hidden />
                      <span className="min-w-0 break-words">
                        {name}
                        {r.beside && ` (${t("near {place}", { place: r.beside })})`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!!results.data?.length && <PlaceCredit className="mt-1.5" />}
        </div>
      )}
    </Section>
  );
}

/** Why an alert could never, or would always, go off ("Hourly chance of rain: never above 150%"), or null. */
function reachText(metric: RuleMetric, op: RuleOp, value: number, units: UnitPrefs, t: Translator): string | null {
  const reach = ruleReach(metric, op, value);
  if (!reach) return null;
  const def = metricDef(metric);
  const vars = { metric: t(def.label), value: formatThreshold(def.kind, value, units) };
  if (reach === "never") return op === "above" ? t("{metric}: never above {value}", vars) : t("{metric}: never below {value}", vars);
  return op === "above" ? t("{metric}: always above {value}", vars) : t("{metric}: always below {value}", vars);
}

function RulesPanel({ notifications }: { notifications: Notifications }) {
  const settings = useAlertsStore((s) => s.settings);
  const rules = useAlertsStore((s) => s.rules);
  const places = useAlertsStore((s) => s.places);
  const addRule = useAlertsStore((s) => s.addRule);
  const updateRule = useAlertsStore((s) => s.updateRule);
  const removeRule = useAlertsStore((s) => s.removeRule);
  const units = useAppStore((s) => s.units);
  const location = useAppStore((s) => s.location);
  const exampleWatched = useExampleWatched();
  const example = isExample(location) && !exampleWatched;
  const t = useT();

  const [metric, setMetric] = useState<RuleMetric>("bite");
  const def = metricDef(metric);
  const [op, setOp] = useState<RuleOp>(def.defaultOp);
  const suggested = (d: MetricDef) => ({ text: String(Math.round(toDisplay(d.kind, d.defaultValue, units))), units });
  // The number keeps the units it was typed in: switching units with the form open converts it.
  const [typed, setTyped] = useState(() => suggested(def));
  const value = retype(def.kind, typed.text, typed.units, units);
  const [also, setAlso] = useState<Needed[]>([]);
  const [placeId, setPlaceId] = useState<string>(CURRENT_PLACE_ID);
  const [hours, setHours] = useState<number>(24);

  const pickMetric = (m: RuleMetric) => {
    const d = metricDef(m);
    setMetric(m);
    setOp(d.defaultOp);
    setTyped(suggested(d));
  };
  const placeName = (id: string) =>
    id === CURRENT_PLACE_ID ? (example ? t("Selected location") : t("Selected location ({name})", { name: location.name })) : (places.find((p) => p.id === id)?.name ?? t("Removed place"));
  const n = Number(value);
  const isNumber = value.trim() !== "" && Number.isFinite(n);
  // To a decimal, as the list shows it.
  const threshold = fromDisplay(def.kind, Math.round(n * 10) / 10, units);
  const problem = isNumber ? reachText(metric, op, threshold, units, t) : null;
  const valid = isNumber && !problem;
  const unit = unitLabel(def.kind, units);
  const paused = !settings.enabled
    ? t("Paused: Notify me is off")
    : settings.custom === false
      ? t("Paused: My custom alerts is off")
      : notifications.perm === "denied" || notifications.perm === "unsupported"
        ? t("Paused: notifications are blocked")
        : notifications.perm === "default"
          ? t("Paused: notifications aren't allowed yet")
          : null;
  const pausedAt = (r: AlertRule) => paused ?? (example && r.placeId === CURRENT_PLACE_ID ? t("Waiting for a place to watch") : reachText(r.metric, r.op, r.value, units, t));
  const alsoText = alsoOn(also, settings, t);
  const box = useRef<HTMLElement>(null);
  const focusOn = useFocusAfter(box);
  /** The last alert added or deleted, for screen readers. */
  const [done, setDone] = useState<string | null>(null);
  const nameOf = (r: Pick<AlertRule, "metric" | "op" | "value" | "placeId" | "hours">) => `${describeRule(r.metric, r.op, r.value, units, t)}, ${t("{place}, next {n} h", { place: placeName(r.placeId), n: r.hours })}`;
  const remove = (e: React.MouseEvent, i: number) => {
    const r = rules[i]!;
    removeRule(r.id);
    setDone(t("Deleted: {name}", { name: nameOf(r) }));
    const next = rules[i + 1] ?? rules[i - 1];
    focusOn(e, next ? `[data-rule="${next.id}"] button` : "[data-none]");
  };
  /** After adding or ticking one on: what that switched on with it, and the permission it needs. */
  const switchedOn = (change: () => void) => {
    change();
    setAlso(switchedOnBy(settings, useAlertsStore.getState().settings));
    if (notifications.perm !== "granted") void notifications.request();
  };

  return (
    <Section ref={box} title={t("Custom alerts")} subtitle={t("Get notified when a forecast crosses your threshold, once a day per alert")}>
      <Told>{[done, alsoText].filter(Boolean).join(" ") || null}</Told>
      {rules.length === 0 ? (
        <p data-none tabIndex={-1} className="text-sm text-ink-2 outline-none">{t("For example: wind at flight altitude below {speed}, or bite index above 70.", { speed: formatters(units).wind(15 * MPH_TO_MS) })}</p>
      ) : (
        <ul className="-mx-1 divide-y divide-line">
          {rules.map((r, i) => (
            <li key={r.id} data-rule={r.id} className="flex items-center gap-2 px-1 py-2">
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm ${r.enabled ? "text-ink" : "text-ink-2"}`}>{describeRule(r.metric, r.op, r.value, units, t)}</p>
                <p className="truncate note">
                  {t("{place}, next {n} h", { place: placeName(r.placeId), n: r.hours })}
                </p>
                {r.enabled && pausedAt(r) && <p className="note text-ink">{pausedAt(r)}</p>}
              </div>
              <label className="flex shrink-0 items-center gap-1.5 note">
                <input
                  type="checkbox"
                  aria-label={`${t("On")}, ${nameOf(r)}`}
                  checked={r.enabled}
                  onChange={(e) => {
                    setDone(null);
                    if (e.target.checked) switchedOn(() => updateRule(r.id, { enabled: true }));
                    else updateRule(r.id, { enabled: false });
                  }}
                  className="size-4 accent-[var(--color-accent)]"
                />
                {t("On")}
              </label>
              <IconButton label={`${t("Delete alert")}: ${describeRule(r.metric, r.op, r.value, units, t)}`} size="sm" onClick={(e) => remove(e, i)}>
                <Trash2 className="size-4" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {alsoText && <p className="note mt-2 text-ink">{alsoText}</p>}
      {notifications.native && (metric === "bite" || rules.some((r) => r.metric === "bite")) && (
        <p className="note mt-2">{t("While the app is closed, the water's temperature is estimated and the river's flow isn't known, so a bite index alert can differ from the Angler page.")}</p>
      )}

      {rules.length < MAX_RULES && (
        <form
          className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            const rule = { metric, op, value: threshold, placeId, hours, enabled: true };
            switchedOn(() => addRule(rule));
            setDone(t("Added: {name}", { name: nameOf(rule) }));
          }}
        >
          <label className="col-span-2 sm:col-span-1">
            <span className="note mb-1.5 block">{t("When")}</span>
            <select value={metric} onChange={(e) => pickMetric(e.target.value as RuleMetric)} className={INPUT}>
              {GROUPS.map((g) => (
                <optgroup key={g} label={t(g)}>
                  {METRICS.filter((m) => m.group === g).map((m) => (
                    <option key={m.id} value={m.id}>
                      {t(m.label)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            <span className="note mb-1.5 block">{t("Is")}</span>
            <select value={op} onChange={(e) => setOp(e.target.value as RuleOp)} className={INPUT}>
              <option value="above">{t("Above")}</option>
              <option value="below">{t("Below")}</option>
            </select>
          </label>
          <label>
            <span className="note mb-1.5 block">{unit ? t("Value ({unit})", { unit }) : t("Value")}</span>
            <input type="number" inputMode="decimal" step="any" value={value} onChange={(e) => setTyped({ text: e.target.value, units })} className={INPUT} aria-invalid={!valid} aria-describedby={problem ? "rule-problem" : undefined} />
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="note mb-1.5 block">{t("At")}</span>
            <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} className={INPUT}>
              <option value={CURRENT_PLACE_ID}>{t("Selected location")}</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="note mb-1.5 block">{t("Within")}</span>
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={INPUT}>
              {WINDOWS.map((h) => (
                <option key={h} value={h}>
                  {t("{n} hours", { n: h })}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <Button type="submit" variant="primary" className="w-full" disabled={!valid}>
              <Plus className="size-4" aria-hidden />
              {t("Add alert")}
            </Button>
          </div>
          {problem && (
            <p id="rule-problem" role="status" className="note col-span-full text-ink">
              {problem}
            </p>
          )}
        </form>
      )}
    </Section>
  );
}

/**
 * Notification settings, saved places and custom alerts: the /alerts page, and the Alerts part of Settings (`inside` its
 * list of sections). Stored on this device, and on the account when it syncs.
 */
/** The practice warning: opened by a tap here and by nothing else. */
function PracticePanel() {
  const t = useT();
  const [state, setState] = useState<"closed" | "open" | "bar">("closed");
  const button = useRef<HTMLButtonElement>(null);
  // The focus was on the button: what covered the page is gone from it by the next moment, and can't give it back itself.
  const toButton = useCallback(() => void setTimeout(() => button.current?.focus({ preventScroll: true })), []);
  const close = useCallback(
    (back: boolean) => {
      setState("closed");
      if (back) toButton();
    },
    [toButton],
  );
  const bar = useCallback(() => {
    setState("bar");
    toButton();
  }, [toButton]);
  return (
    <Section title={t("Practice")}>
      <p className="note">{t("Try out a tornado warning before a real one comes: a real tornado's radar moves over your town, you go to your safe place, and see how long it took.")}</p>
      <Button ref={button} size="sm" className="mt-3 h-auto min-h-8 max-w-full py-1 whitespace-normal" onClick={() => setState("open")}>
        {t("Practice a tornado warning")}
      </Button>
      <LayerPart load={practiceHost} on={state !== "closed"} props={{ bar: state === "bar", onBar: bar, onClose: close }} says={{ loading: t("Loading"), failed: t("The practice couldn't load. Trying again."), card: "mt-2" }} />
    </Section>
  );
}

export function AlertsSettings({ inside = false }: { inside?: boolean }) {
  const hydrated = useAlertsStore((s) => s.hydrated);
  const notifications = usePermission();
  const synced = useSyncOn();
  const t = useT();
  if (!hydrated) return <Skeleton className="h-64 w-full" />;
  const Frame = inside ? Fragment : Sections;
  return (
    <Frame>
      <NotificationsPanel notifications={notifications} />
      <PracticePanel />
      <MoreAlertsPanel notifications={notifications} />
      <PlacesPanel />
      <RulesPanel notifications={notifications} />
      <p className="page-section note pt-4">{synced
          ? t("Places and alerts are synced with your account. Notifications can be late or missed; always follow official warnings.")
          : t("Places and alerts are stored on this device only. Notifications can be late or missed; always follow official warnings.")}</p>
    </Frame>
  );
}
