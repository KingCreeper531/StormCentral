"use client";

import { AlarmClock, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNow } from "@/hooks/use-now";
import { ALERT_CATEGORIES, type AlertSettings } from "@/lib/alerting/types";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { nightMuted, nightSilent, nightTest } from "@/lib/native/night-alarm";
import { nativeAlerts, type NativeNight, type NightProblem } from "@/lib/native/storm-alerts";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Toggle } from "../ui/toggle";

/** What Android's settings keep it from, and the name of the page to change that on. */
const PROBLEM: Record<NightProblem, { says: string; button: string }> = {
  unused: { says: "Android puts away apps that nobody opens for a few months. Then nothing is checked and nothing rings. On the app's page, switch off the setting for unused apps.", button: "App settings" },
  notifications: { says: "Storm Central's notifications are off, so nothing can ring.", button: "Notification settings" },
  channel: { says: "The alarm's own notification category is off or has no sound.", button: "Alarm category settings" },
  channelLow: { says: "The alarm's own notification category is set low, so it can't open over the lock screen.", button: "Alarm category settings" },
  silence: { says: "Do Not Disturb is on and silences everything, alarms too.", button: "Do Not Disturb settings" },
  noAlarms: { says: "Do Not Disturb is on and doesn't let alarms through.", button: "Do Not Disturb settings" },
  noAlarmsLater: { says: "Do Not Disturb doesn't let alarms through. When it turns on, this alarm is silent.", button: "Do Not Disturb settings" },
  quiet: { says: "Do Not Disturb is on, and this phone doesn't tell whether it lets alarms through. Look there.", button: "Do Not Disturb settings" },
  volume: { says: "The alarm volume is all the way down.", button: "Sound settings" },
  volumeLow: { says: "The alarm volume is below half.", button: "Sound settings" },
  saver: { says: "Battery Saver is on. It can hold back checks and messages, so a warning can come late or not at all.", button: "Battery Saver settings" },
  restricted: { says: "Android doesn't let Storm Central run in the background, so nothing is checked while it's closed.", button: "App settings" },
  battery: { says: "Battery optimization can delay the checks by an hour or more. After about a week without opening Storm Central, Android may check only once a day.", button: "Allow background activity" },
  screen: { says: "Android doesn't let the alarm open over the lock screen. It rings, but only as a notification, and the next sound from another app ends it.", button: "Allow it" },
  offline: { says: "The phone has no connection, or is in flight mode. No warning gets through.", button: "Connection settings" },
  data: { says: "Without Wi-Fi, Android gives Storm Central no data in the background, so nothing is checked while it's closed. Allow it unrestricted data.", button: "Data settings" },
};

const BOX = "mt-3 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5 note";
/** For very large text. */
const WRAPS = "h-auto min-h-8 max-w-full py-1 text-left whitespace-normal";

/** The same for a screen reader, once and not every second. */
function testSpoken(test: NativeNight["test"], now: number, t: Translator): string | null {
  const is = nightTest(test, now);
  if (is === "rang") return t("The test rang.");
  return typeof is === "number" || is === "now" ? t("It rings in 10 seconds. Lock the phone now.") : testLine(test, now, t);
}

function testLine(test: NativeNight["test"], now: number, t: Translator): string | null {
  const is = nightTest(test, now);
  if (is === null) return null;
  if (is === "rang") return t("The test rang {time}.", { time: timeAgo(test!.rang!, now, t) });
  if (is === "now") return t("It's about to ring.");
  if (is === "missed") return t("The test hasn't rung. See what's in the way, or look for a battery setting for Storm Central in the phone's settings.");
  return t("It rings in {n} s. Lock the phone now.", { n: is });
}

/**
 * The alarm for tornado warnings (android/.../NightAlarm.java): its switch, a test, and what keeps it from ringing on
 * this phone. Only builds for trying it on a real phone tell the page about it, so nobody else sees this.
 */
export function NightAlarm({
  night,
  fast,
  settings,
  places,
  here,
  onNotify,
  onSettings,
  onSave,
  refresh,
}: {
  night: NativeNight;
  /** Our server wakes the phone for warnings. */
  fast: boolean;
  settings: AlertSettings;
  /** The names of the saved places: the only ones it rings for. */
  places: string[];
  /** The selected location, to save as the first place. */
  here: string | null;
  onNotify: () => void;
  onSettings: (patch: Partial<AlertSettings>) => void;
  onSave: () => void;
  refresh: () => void;
}) {
  const t = useT();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const where = nightTest(night.test, now);
  const expecting = typeof where === "number" || where === "now";
  const line = testLine(night.test, now, t);
  const muted = nightMuted(settings);

  // The regular look at the phone's status is too slow for something that is just happening.
  useEffect(() => {
    if (!expecting) return;
    const every = setInterval(refresh, 2000);
    return () => clearInterval(every);
  }, [expecting, refresh]);

  const change = async (what: Promise<unknown>) => {
    setBusy(true);
    await what.catch(() => {});
    setBusy(false);
    refresh();
  };
  const open = (problem: NightProblem) => {
    setClosed(false);
    // Android's own question fits better than a page, and the app has it already.
    const what = problem === "battery" ? nativeAlerts.requestBatteryExemption() : nativeAlerts.nightSettings({ problem });
    what.catch(() => setClosed(true));
  };

  const ways = [
    !settings.enabled && { id: "notify", silent: true, says: t("Notify me is off, so nothing is checked."), button: t("Turn on Notify me"), press: onNotify },
    places.length === 0 && { id: "places", silent: true, says: t("It rings only for saved places, not for one you just look at, and none is saved."), button: here ? t("Save {name}", { name: here }) : t("Where are you?"), press: onSave },
    muted.length > 0 && {
      id: "kinds",
      silent: true,
      says: t("Switched off under Notify me about, so the alarm doesn't ring for it: {what}.", { what: ALERT_CATEGORIES.filter((c) => muted.includes(c.id)).map((c) => t(c.label)).join(", ") }),
      button: t("Turn on"),
      press: () => onSettings({ categories: { ...settings.categories, ...Object.fromEntries(muted.map((k) => [k, true])) } }),
    },
    // One that a later build knows about has no words here.
    ...night.problems.filter((p) => PROBLEM[p]).map((p) => ({ id: p, silent: nightSilent(p, fast), says: t(PROBLEM[p].says), button: t(PROBLEM[p].button), press: () => open(p) })),
  ].filter((w) => !!w);

  if (night.phone === "old")
    return (
      <div className={BOX}>
        <p className="font-medium text-ink">{t("Wake me for tornado warnings")}</p>
        <p className="mt-1">{t("This alarm needs Android 8 or newer.")}</p>
      </div>
    );

  return (
    <div className={BOX}>
      <Toggle label={t("Wake me for tornado warnings")} checked={night.on} onChange={(on) => void change(nativeAlerts.nightSwitch({ on }))} />
      {night.on && places.length > 0 && <p className="mb-1.5 font-medium text-ink">{t("Rings for: {places}", { places: places.join(", ") })}</p>}
      <p>
        {t(
          "An alarm that rings over the lock screen, also on silent, when one of your saved places in the U.S. is inside a tornado warning, an extreme wind warning or a flash flood emergency. Day and night, until you press “I'm awake” or for 5 minutes.",
        )}
      </p>
      <p className="mt-2 font-medium text-ink">{t("Only an extra. The alarm can come late or not at all.")}</p>
      <p className="mt-1">
        {fast
          ? t("Warnings usually reach this phone a minute or two after they're issued, but not always.")
          : t("Without fast warnings, Android checks only about every 15 minutes, and less often while the phone sleeps. A tornado can be there sooner.")}{" "}
        {t("After the phone restarts, also for an update at night, nothing is checked until you unlock it once. After a force stop, nothing is checked until you open Storm Central.")}
      </p>
      <p className="mt-1">{t("If you switch this on while a warning is already in effect, it rings for that one only if it gets worse.")}</p>
      <p className="mt-1">{t("Keep Wireless Emergency Alerts on in the phone's settings. A weather radio with an alarm is the safest way to be woken.")}</p>
      {night.on && (
        <>
          <div className="mt-3 border-t border-line pt-2.5">
            <p className="font-medium text-ink" role="status">
              {ways.length === 0 ? t("Nothing in the way right now.") : t("In the way right now: {n}", { n: ways.length })}
            </p>
            {ways.length > 0 && (
              <ul className="mt-1.5 space-y-2.5">
                {ways.map((w) => (
                  <li key={w.id}>
                    <p className={cn(w.silent && "text-nogo")}>{w.says}</p>
                    <Button size="sm" className={cn("mt-1.5", WRAPS)} onClick={w.press}>
                      <Settings2 className="size-4 shrink-0" aria-hidden />
                      {w.button}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div role="status">{closed && <p className="mt-2 text-nogo">{t("Couldn't open that page. Look for it in the phone's settings.")}</p>}</div>
            <p className="mt-2">
              {t("It needs a connection, so not flight mode. If the phone has a sleep schedule or other Do Not Disturb rules, let alarms through there too. During a call it may ring only afterwards.")}
            </p>
            <p className="mt-1">{t("Look here again before a night with storms: this only shows how the phone is set right now. Leave it on the charger, as Battery Saver can turn on by itself.")}</p>
            {night.phone === "samsung" && (
              <p className="mt-1">
                {t("Samsung phones put apps to sleep that nobody opens for a few days. In the phone's settings, under Battery and Background usage limits, add Storm Central to the apps that never sleep.")}
              </p>
            )}
          </div>
          <div className="mt-3 border-t border-line pt-2.5">
            <Button size="sm" className={WRAPS} onClick={() => void change(nativeAlerts.nightTest())} disabled={busy || expecting}>
              <AlarmClock className="size-4 shrink-0" aria-hidden />
              {t("Try it now")}
            </Button>
            <p className="mt-1.5">{t("Rings in 10 seconds, as loud as a real one, and says TEST.")}</p>
            {line && (
              <p className="mt-1.5 font-medium text-ink" aria-hidden>
                {line}
              </p>
            )}
            <p className="sr-only" role="status">
              {testSpoken(night.test, now, t)}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
