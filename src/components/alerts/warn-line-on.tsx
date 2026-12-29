"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { useWebPush } from "@/lib/push/web-push";
import { Button } from "../ui/button";
import { usePushOffer, useWarnMe } from "./closed-warnings";
import { useClosingQuits, useNotifySwitch, usePermission } from "./use-permission";

/**
 * "Turn on" in Daily's line: the same as "Warn me" in the settings where our server can wake this browser, and else as
 * their switch "Notify me". Beside it stands whether warnings come while the app is closed, as it is on this device.
 */
export function TurnOn({ name, title, words, push, pressed, early, onPress, onRefused }: { name: string; title: React.ReactNode; words: string; push: boolean; pressed: boolean; early: boolean; onPress: () => void; onRefused: () => void }) {
  const t = useT();
  const key = usePushOffer(push);
  const { warnMe, busy } = useWarnMe(key);
  const problem = useWebPush(({ state }) => !!state?.problem);
  const { native, perm, request } = usePermission();
  const { setEnabled } = useNotifySwitch({ perm, request });
  const closingQuits = useClosingQuits();
  const asking = push && key === undefined;
  const closed = native || (push ? !!key : !!desktopBridge() && !closingQuits);
  const [working, setWorking] = useState(false);

  const press = async () => {
    setWorking(true);
    onPress();
    if (push && key) await warnMe();
    else if (!(await setEnabled(true))) onRefused();
    setWorking(false);
  };
  const when = closed ? (desktopBridge() ? t("Also while its window is closed.") : t("Also while the app is closed.")) : t("While Storm Central is open.");
  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });
  useEffect(() => {
    if (early && !asking) void latest.current();
  }, [early, asking]);
  // Refused by the browser's question: the line has nothing more to offer, the settings say how to allow it.
  const denied = pressed && !busy && !working && !native && typeof Notification !== "undefined" && Notification.permission !== "granted";
  useEffect(() => {
    if (denied) onRefused();
  }, [denied, onRefused]);

  return (
    <>
      <p role="status" className={words}>
        {pressed && !working && !busy ? (
          <>
            <b className="block font-semibold">{t("Warnings are on for {place}.", { place: name })}</b>
            <span className="text-ink-2">{push && key ? (problem ? t("This couldn't be set up yet. Alerts in the settings says why.") : t("A test comes in a few seconds.")) : when}</span>
          </>
        ) : (
          <>
            {title}
            <span className="text-ink-2">{asking ? "\u00a0" : when}</span>
          </>
        )}
      </p>
      {!(pressed && !working && !busy) && (
        <Button size="sm" className="pointer-coarse:min-h-11" disabled={working || busy || asking} onClick={() => void press()}>
          {t("Turn on")}
        </Button>
      )}
    </>
  );
}
