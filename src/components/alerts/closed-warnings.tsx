"use client";

import { Bell, BellRing } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { useThisDevice } from "@/hooks/use-this-device";
import { outsideUs } from "@/lib/outside-us";
import { PERMISSION_EVENT, subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { watchedPlaces } from "@/lib/alerting/watch";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { isAndroid, isApple } from "@/lib/push/device";
import type { PushState } from "@/lib/push/store";
import { askForTest, readState, serverKey, switchOff, switchOn, useWebPush, type TestResult } from "@/lib/push/web-push";
import { GITHUB_REPO } from "@/lib/platform";
import { timeAgo } from "@/lib/time";
import { useAlertsStore } from "@/store/alerts-store";
import { Button, buttonClass } from "../ui/button";
import { cn } from "@/lib/utils";
import { NeedsPlace, useWatchesNowhere } from "../shell/needs-place";
import { useWatchConfig } from "./alert-checks";
import { notifyMe, placesNow } from "./notify-me";
import { useArrival } from "./use-warned";
import { IphoneSteps } from "./iphone-steps";

/** How long a test may take before the page stops saying that it's on its way. */
const LATE_MS = 60_000;

const PROBLEM: Record<NonNullable<PushState["problem"]>, string> = {
  server: "Our server couldn't be reached. This is tried again while the app is open.",
  full: "Our server has no room for more devices right now. This is tried again while the app is open.",
  off: "Our server isn't sending warnings right now.",
  browser: "Your browser couldn't set this up. Try again in a moment.",
  lost: "Your browser has ended this. Switch it on again.",
};
const RESULT: Record<Exclude<TestResult, "sent">, string> = {
  again: "Our server doesn't know this device any more. Close the app, open it again, and try once more.",
  limit: "That was the last test for this hour.",
  off: PROBLEM.off,
  failed: "The test couldn't be sent. Check the connection and try again.",
};

/** Our server's key, once it's known that it serves browsers; null when it doesn't. Asked for only where it can lead somewhere. */
export const usePushOffer = (ask: boolean): string | null | undefined => usePushKey(ask).key;

const KEY_AGAIN_MS = 15_000;
/** The same, and whether our server didn't answer: then it's asked again, by itself. */
export function usePushKey(ask: boolean): { key: string | null | undefined; failed: boolean } {
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ask) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const get = async () => {
      clearTimeout(timer);
      const k = await serverKey();
      if (!live) return;
      setKey((was) => (k === undefined ? was : k));
      setFailed(k === undefined);
      clearTimeout(timer);
      if (k === undefined) timer = setTimeout(get, KEY_AGAIN_MS);
      else window.removeEventListener("online", get);
    };
    void get();
    window.addEventListener("online", get);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("online", get);
    };
  }, [ask]);
  return { key, failed };
}

const usePermission = () => useSyncExternalStore((cb) => (typeof window === "undefined" ? () => {} : subscribePermission(cb)), webPermission, () => "default" as const);

/** "Warn me": Apple's question, then a test that can be seen on the locked phone. */
export function useWarnMe(key: string | null | undefined) {
  const cfg = useWatchConfig();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const test = async (delay: 0 | 20) => {
    setBusy(true);
    setResult(null);
    setResult(await askForTest(delay));
    setBusy(false);
  };
  const warnMe = async () => {
    if (!key || !cfg) return;
    setBusy(true);
    const wasOn = useAlertsStore.getState().settings.enabled;
    notifyMe(true);
    try {
      if ((await switchOn(key, { ...cfg, settings: useAlertsStore.getState().settings, places: placesNow().places })) === "granted" && !useWebPush.getState().state?.problem) await test(20);
    } catch {
      await readState();
    }
    if (!wasOn && webPermission() !== "granted") notifyMe(false);
    window.dispatchEvent(new Event(PERMISSION_EVENT));
    setBusy(false);
  };
  useOutlineHere();
  const all = cfg ? watchedPlaces(cfg) : [];
  // Our server only watches the National Weather Service.
  return { warnMe, test, busy, result, places: all.filter((p) => !outsideUs(p)), left: all.filter(outsideUs) };
}

/** The places it can do nothing for, by name: nobody may count on it there. */
export function NotFor({ places, className }: { places: readonly { name: string }[]; className?: string }) {
  const t = useT();
  if (!places.length) return null;
  return <p className={cn("font-medium text-ink", className)}>{t("Not for {places}: our server only has U.S. warnings.", { places: places.map((p) => p.name).join("; ") })}</p>;
}

export function HowToAllow() {
  const t = useT();
  return (
    <p className="text-nogo">
      {isApple()
        ? t("Notifications are off for Storm Central. To turn them on: open the Settings app, then Notifications, then Storm Central, and switch on Allow Notifications. Then come back here.")
        : isAndroid()
          ? t("Notifications are blocked for Storm Central. In Chrome: tap the sign beside the address, then Permissions, then Notifications. On your home screen: hold Storm Central's icon, then tap App info, then Notifications. Then come back here.")
          : t("Notifications are blocked for this site. Allow them in your browser's settings for this site (the sign beside the address), then come back here.")}
    </p>
  );
}

function testLine(test: PushState["test"], now: number, t: Translator): string | null {
  if (!test) return null;
  if (test.took != null) return t("The last test arrived {time}.", { time: timeAgo(test.at + test.took, now, t) });
  if (now < test.at) return t("A test comes in a few seconds. Lock your device now to see how it looks.");
  return now - test.at < LATE_MS ? t("The test is on its way.") : t("The test hasn't arrived yet. It may still come.");
}

function Works({ state, places, left, busy, test, result }: { state: PushState } & Pick<ReturnType<typeof useWarnMe>, "places" | "left" | "busy" | "test" | "result">) {
  const t = useT();
  const now = useNow(1000);
  const enabled = useAlertsStore((s) => s.settings.enabled);
  const last = Math.max(state.registeredAt ?? 0, state.heardAt ?? 0);
  const ready = enabled && places.length > 0 && !!state.registered && !state.problem;
  const waiting = !!state.test && state.test.took == null && now - state.test.at < LATE_MS;
  // The service worker writes down that it came.
  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => void readState(), 2000);
    return () => clearInterval(every);
  }, [waiting]);
  const line = result && result !== "sent" ? t(RESULT[result]) : testLine(state.test, now, t);
  return (
    <>
      <p className="mt-2 font-medium text-ink" role="status">
        {!enabled
          ? t("Paused, because Notify me is off.")
          : !places.length
            ? t(left.length ? "Paused: no place in the U.S. is being watched." : "Paused: no place is being watched.")
            : ready
              ? t("On for {places}.", { places: places.map((p) => p.name).join("; ") })
              : state.problem
                ? t(PROBLEM[state.problem])
                : t("Getting ready. This needs a connection.")}
      </p>
      <NotFor places={left} className="mt-1" />
      {last > 0 && <p className="mt-1">{t("Last contact with our server: {time}.", { time: timeAgo(last, now, t) })}</p>}
      {line && (
        <p className="mt-1" role="status">
          {line}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void test(20)} disabled={!ready || busy || waiting}>
          <Bell className="size-4" aria-hidden />
          {t("Send a test")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void switchOff().catch(() => {})} disabled={busy}>
          {t("Switch off")}
        </Button>
      </div>
    </>
  );
}

/** On Android our app comes first: it needs nobody to wake it. The browser can't tell whether it's installed, so what both together do is said. */
function AndroidFirst({ on }: { on: boolean }) {
  const t = useT();
  if (on) return <p className="mt-2">{t("If you have our Android app too, switch this off in one of them, or every warning comes twice.")}</p>;
  return (
    <div className="mb-3 border-b border-line pb-3">
      <p>{t("Our Android app checks for warnings by itself about every 15 minutes while it's closed, and for rain and lightning if you want. It doesn't depend on our server for warnings.")}</p>
      <a href={`https://github.com/${GITHUB_REPO}/releases/latest`} target="_blank" rel="noreferrer" className={buttonClass("primary", "md", "mt-3 h-auto min-h-9 max-w-full shrink py-2 text-center whitespace-normal")}>
        {t("Get the Android app")}
      </a>
      <p className="mt-3 font-medium text-ink">{t("Or without the app, in this browser. Use only one of the two, or every warning comes twice.")}</p>
    </div>
  );
}

/**
 * Warnings from our server while the app is closed, in the Alerts settings: on an iPhone the way to the Home Screen
 * first, then the button, and from then on whether it works. Not there at all unless our server serves browsers.
 */
export function ClosedWarnings() {
  const t = useT();
  const device = useThisDevice();
  const key = usePushOffer(device !== "no");
  const { state } = useWebPush();
  const permission = usePermission();
  const { warnMe, test, busy, result, places, left } = useWarnMe(key);
  const nowhere = useWatchesNowhere();
  const box = useRef<HTMLDivElement>(null);
  const there = device !== "no" && !(!key && !state?.on && !state?.leaving);
  useArrival(box, "#closed-warnings", there);
  useEffect(() => {
    if (device === "can") void readState();
  }, [device]);
  // One that is on says how it is, also when our server doesn't answer.
  if (!there) return null;

  const on = !!state?.on && permission === "granted";
  const android = device === "can" && isAndroid();

  return (
    <div ref={box} tabIndex={-1} className="mt-4 scroll-mt-20 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-3 note outline-none" data-closed-warnings>
      <h3 className="mb-1.5 text-[0.9375rem] font-semibold text-ink">{t("Warnings while the app is closed")}</h3>
      {device === "add" && <IphoneSteps />}
      {device === "update" && <p>{t("This needs iOS 16.4 or newer. You can update in the Settings app, under General.")}</p>}
      {device === "safari" && <p>{t("On an iPhone this only works from Safari. Open this page there.")}</p>}
      {device === "ipad" && <p>{t("On an iPad: open this page in Safari, tap Share, then Add to Home Screen. Open Storm Central from there, and press Warn me.")}</p>}
      {device === "can" && (
        <>
          {android && !on && <AndroidFirst on={false} />}
          <p>{t("Our server watches the National Weather Service and sends new warnings to this device, usually a minute or two after they're issued. They can be late or never arrive, and none come while our server is down.")}</p>
          {permission === "denied" ? (
            <div className="mt-2">
              <HowToAllow />
            </div>
          ) : on ? (
            <>
              <Works state={state} places={places} left={left} busy={busy} test={test} result={result} />
              {android && <AndroidFirst on />}
            </>
          ) : (
            <>
              {state?.leaving && <p className="mt-2 font-medium text-ink">{t("Off. Our server is still being asked to forget this device.")}</p>}
              {state?.problem && <p className="mt-2 font-medium text-ink">{t(PROBLEM[state.problem])}</p>}
              {key && (
                <Button variant={android ? "secondary" : "primary"} className="mt-3" onClick={() => void warnMe()} disabled={busy || !places.length}>
                  <BellRing className="size-4" aria-hidden />
                  {t("Warn me")}
                </Button>
              )}
              {places.length > 0 ? <p className="mt-2">{t("For {places}.", { places: places.map((p) => p.name).join("; ") })}</p> : left.length > 0 ? null : nowhere ? <NeedsPlace className="mt-2" /> : <p className="mt-2">{t("Save a place first, below.")}</p>}
              <NotFor places={left} className="mt-2" />
            </>
          )}
          {state?.problem === "lost" && key && permission === "granted" && (
            <Button variant="primary" className="mt-3" onClick={() => void warnMe()} disabled={busy}>
              <BellRing className="size-4" aria-hidden />
              {t("Warn me")}
            </Button>
          )}
          <p className="mt-3">{t("Our server only knows which squares of the map your places are in, each about 3.5 by 3 miles, not where exactly or who you are. It forgets them when you switch this off, or after 60 days without contact.")}</p>
        </>
      )}
      <p className="mt-3">
        {isApple() && t("Silent mode and Focus also silence these.")} {t("This is not an official warning system, and no notification doesn't mean that you're safe. Keep Wireless Emergency Alerts on, and have a weather radio.")}
      </p>
    </div>
  );
}
