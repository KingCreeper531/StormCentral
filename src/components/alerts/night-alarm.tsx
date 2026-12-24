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
import { Toggle } from "../ui/misc";

/** What Android's settings keep it from, and the name of the page to change that on. */
const PROBLEM: Record<NightProblem, { says: string; button: string }> = {
  notifications: { says: "Storm Central's notifications are off, so nothing can ring.", button: "Notification settings" },
  channel: { says: "The alarm's own notification category is off or has no sound.", button: "Alarm category settings" },
  channelLow: { says: "The alarm's own notification category is set low, so it can't open over the lock screen.", button: "Alarm category settings" },
  silence: { says: "Do Not Disturb is on and silences everything, alarms too.", button: "Do Not Disturb settings" },
  noAlarms: { says: "Do Not Disturb is on and doesn't let alarms through.", button: "Do Not Disturb settings" },
  noAlarmsLater: { says: "Do Not Disturb doesn't let alarms through. When it turns on, this alarm is silent.", button: "Do Not Disturb settings" },
  volume: { says: "The alarm volume is all the way down.", button: "Sound settings" },
  volumeLow: { says: "The alarm volume is below half.", button: "Sound settings" },
  restricted: { says: "Android doesn't let Storm Central run in the background, so nothing is checked while it's closed.", button: "App settings" },
  battery: { says: "Battery optimization can delay the checks by an hour or more.", button: "Allow background activity" },
  screen: { says: "Android doesn't let the alarm open over the lock screen. It rings, but only as a notification.", button: "Allow it" },
};

/** For very large text. */
const WRAPS = "h-auto min-h-8 max-w-full py-1 text-left whitespace-normal";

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
  unwatched,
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
  /** No place is being watched. */
  unwatched: boolean;
  /** The selected location, to save as the first place. */
  here: string;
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
    unwatched && { id: "places", silent: true, says: t("No place is being watched now."), button: t("Save {name}", { name: here }), press: onSave },
    muted.length > 0 && {
      id: "kinds",
      silent: true,
      says: t("Switched off under Notify me about, so the alarm doesn't ring for it: {what}.", { what: ALERT_CATEGORIES.filter((c) => muted.includes(c.id)).map((c) => t(c.label)).join(", ") }),
      button: t("Turn on"),
      press: () => onSettings({ categories: { ...settings.categories, ...Object.fromEntries(muted.map((k) => [k, true])) } }),
    },
    // One that a later build knows about has no words here.
    ...night.problems.filter((p) => PROBLEM[p]).map((p) => ({ id: p, silent: nightSilent(p), says: t(PROBLEM[p].says), button: t(PROBLEM[p].button), press: () => open(p) })),
  ].filter((w) => !!w);

  return (
    <div className="mt-3 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5 note">
      <Toggle label={t("Wake me for tornado warnings")} checked={night.on} onChange={(on) => void change(nativeAlerts.nightSwitch({ on }))} />
      <p>
        {t(
          "An alarm that rings over the lock screen, also on silent, when a place you watch in the U.S. is inside a tornado warning, an extreme wind warning or a flash flood emergency. Day and night, until you press “I'm awake” or for 5 minutes.",
        )}
      </p>
      <p className="mt-2 font-medium text-ink">{t("Only an extra. The alarm can come late or not at all.")}</p>
      <p className="mt-1">
        {fast
          ? t("Warnings usually reach this phone a minute or two after they're issued, but not always.")
          : t("Without fast warnings, Android checks only about every 15 minutes, and less often while the phone sleeps. A tornado can be there sooner.")}{" "}
        {t("After the phone restarts, nothing is checked until you unlock it once.")}
      </p>
      <p className="mt-1">{t("Keep Wireless Emergency Alerts on in the phone's settings. A weather radio with an alarm is the safest way to be woken.")}</p>
      {night.on && (
        <>
          <div className="mt-3 border-t border-line pt-2.5" role="status">
            {ways.length === 0 ? (
              <p className="text-ink">{t("This phone's settings let it ring.")}</p>
            ) : (
              <>
                <p className="font-medium text-ink">{t("What's in the way right now")}</p>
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
              </>
            )}
            {closed && <p className="mt-2 text-nogo">{t("Couldn't open that page. Look for it in the phone's settings.")}</p>}
          </div>
          <div className="mt-3 border-t border-line pt-2.5">
            <Button size="sm" className={WRAPS} onClick={() => void change(nativeAlerts.nightTest())} disabled={busy || expecting}>
              <AlarmClock className="size-4 shrink-0" aria-hidden />
              {t("Try it now")}
            </Button>
            <p className="mt-1.5">{t("Rings in 10 seconds, as loud as a real one, and says TEST.")}</p>
            {/* Read out once, not every second. */}
            {line && (
              <p className="mt-1.5 font-medium text-ink" aria-live={typeof where === "number" ? "off" : "polite"}>
                {line}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
