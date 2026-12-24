"use client";

import { BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useThisDevice } from "@/hooks/use-this-device";
import { useT } from "@/lib/i18n/use-t";
import { isApple } from "@/lib/push/device";
import { hintDue, noteHint } from "@/lib/push/visits";
import { readState, useWebPush } from "@/lib/push/web-push";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";
import { HowToAllow, usePushOffer, useWarnMe } from "./closed-warnings";
import { IphoneSteps } from "./iphone-steps";

/**
 * On an iPhone, once: after a place was saved, the three steps to the Home Screen, but never on the first visit. And
 * once more when the app is opened from there: the button. Both stay in the Alerts settings.
 */
export default function PushHint() {
  const t = useT();
  const device = useThisDevice();
  const saved = useAlertsStore((s) => s.hydrated && s.places.length > 0);
  const chosen = useAppStore((s) => s.hydrated && s.placeAsked);
  const kind = device === "add" ? "steps" : device === "can" && isApple() ? "button" : null;
  const ready = kind === "steps" ? saved : kind === "button" && (saved || chosen);
  const [due, setDue] = useState(false);
  const [closed, setClosed] = useState(false);
  const { state } = useWebPush();
  useEffect(() => {
    if (!ready || !kind) return;
    const id = requestAnimationFrame(() => setDue(hintDue(kind)));
    if (kind === "button") void readState();
    return () => cancelAnimationFrame(id);
  }, [ready, kind]);
  const key = usePushOffer(ready && due);
  const { warnMe, busy, places } = useWarnMe(key);
  const [pressed, setPressed] = useState(false);
  // Only once it's known that this was never switched on: the storage takes a moment.
  const open = ready && due && !!key && !closed && (kind === "steps" || pressed || state === null);
  useEffect(() => {
    if (open && kind) noteHint(kind);
  }, [open, kind]);
  if (!open) return null;

  const done = pressed && !busy;
  const denied = done && typeof Notification !== "undefined" && Notification.permission === "denied";
  return (
    <section
      aria-label={t("Warnings while the app is closed")}
      className="surface note fixed right-4 left-[calc(var(--rail-w)_+_16px)] bottom-[calc(var(--tabbar-h)_+_12px)] z-50 max-h-[calc(100dvh_-_var(--topbar-h)_-_var(--tabbar-h)_-_24px)] overflow-y-auto p-3 md:right-6 md:bottom-6 md:left-auto md:w-[380px]"
    >
      <div className="mb-1.5 flex items-start gap-2">
        <h2 className="min-w-0 flex-1 pt-1 text-[0.9375rem] font-semibold text-ink">{t("Warnings while the app is closed")}</h2>
        <IconButton size="sm" label={t("Close")} onClick={() => setClosed(true)}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      {kind === "steps" ? (
        <IphoneSteps />
      ) : denied ? (
        <HowToAllow />
      ) : done && state?.on ? (
        <p role="status">{state.problem ? t("This couldn't be set up yet. Alerts in the settings says why.") : t("Lock your phone now: a test comes in a few seconds. Alerts in the settings shows whether it works.")}</p>
      ) : (
        <>
          <p>{t("New warnings from the National Weather Service for {places}. They can be late or never arrive, so keep Wireless Emergency Alerts on.", { places: places.map((p) => p.name).join("; ") })}</p>
          <Button
            variant="primary"
            className="mt-3"
            disabled={busy || !places.length}
            onClick={() => {
              setPressed(true);
              void warnMe();
            }}
          >
            <BellRing className="size-4" aria-hidden />
            {t("Warn me")}
          </Button>
        </>
      )}
      {kind === "steps" && <p className="mt-2">{t("You find this again in the settings, under Alerts.")}</p>}
    </section>
  );
}
