"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { NAMELESS } from "@/lib/nameless";
import { useWebPush } from "@/lib/push/web-push";
import { MAX_PLACES } from "@/store/alerts-store";
import { Button } from "../ui/button";
import { usePushKey, useWarnMe } from "./closed-warnings";
import { warnHere } from "./notify-me";
import { useWarned } from "./use-warned";
import { useClosingQuits, useNotifySwitch, usePermission } from "./use-permission";

/**
 * "Turn on" in Daily's line: the same as "Warn me" in the settings where our server can wake this browser, and else as
 * their switch "Notify me". Beside it stands whether warnings come while the app is closed, as it is on this device.
 */
export function TurnOn({ noRoom, name, title, words, press: look, browser, push, pressed, was, early, onPress, onRefused }: { /** The town can't be added: only notifications are allowed. */ noRoom: boolean; name: string; title: React.ReactNode; words: string; press: string; /** On a computer: a browser that was quit is woken by nobody. */ browser: boolean; push: boolean; pressed: boolean; /** The place they were warned for until this was pressed. */ was?: string; early: boolean; onPress: () => void; onRefused: () => void }) {
  const t = useT();
  const { key, failed } = usePushKey(push);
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
    // The town in the sentence is the one that's watched, whichever was before.
    const back = warnHere();
    let allowed: boolean;
    if (push && key) {
      await warnMe();
      allowed = Notification.permission === "granted";
    } else if (!(allowed = await setEnabled(true))) onRefused();
    if (!allowed) back();
    setWorking(false);
  };
  const when = closed ? (desktopBridge() ? t("Also while its window is closed.") : push && browser ? t("While this browser is running, also in the background.") : t("Also while the app is closed.")) : t("While Storm Central is open.");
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
            {noRoom ? <WhatComes /> : <b className="block font-semibold">{t("Warnings are on for {place}.", { place: name })}</b>}
            {was && <span className="block">{t("Until now it was {place}.", { place: was === NAMELESS ? t("My location") : was })}</span>}
            <span className="text-ink-2">{push && key ? (problem ? t("This couldn't be set up yet. Alerts in the settings says why.") : t("A test comes in a few seconds.")) : when}</span>
          </>
        ) : (
          <>
            {title}
            <span className="text-ink-2">{asking ? (failed ? t("Our server doesn't answer just now. It's asked again.") : "\u00a0") : when}</span>
          </>
        )}
      </p>
      {!(pressed && !working && !busy) && (
        <Button size="sm" className={look} disabled={working || busy || asking} onClick={() => void press()}>
          {t("Turn on")}
        </Button>
      )}
    </>
  );
}

/** Which places warnings come for now, and that there was no room for this one. */
function WhatComes() {
  const t = useT();
  const { text } = useWarned();
  return (
    <>
      {text && <b className="block font-semibold">{text}</b>}
      <span className="block">{t("There's no room for another: {n} places are saved.", { n: MAX_PLACES })}</span>
    </>
  );
}
