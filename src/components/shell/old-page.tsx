"use client";

import { useEffect, useState } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { onOld } from "@/lib/old-page";
import { Button } from "../ui/button";

/** The page tries to load itself again first, while nobody touches it (lib/newer-version). */
const SAID_AFTER_MS = 3 * 60_000;

/** By its name: what weighs them (lib/warning-advice) is 5 KB, and this is on every page. A river's flood can last for weeks. */
const urgent = ({ event }: { event: string }) => /warning|emergency/i.test(event) && event !== "Flood Warning";

/**
 * "There's a new version", for a page so old that parts of it can't be had any more: its notifications may never have
 * begun, and nothing said so. Not beside a warning, nor on air. It's here from the start, for its own file would be gone too.
 */
export function OldPage() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onOld(() => (timer = setTimeout(setLate, SAID_AFTER_MS, true)));
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);
  return late ? <Notice /> : null;
}

function Notice() {
  const t = useT();
  if (useAlertsHere().some(urgent) || /^\/(broadcast|pro-window)/.test(location.pathname)) return null;
  return (
    <div role="status" className="surface fixed right-4 bottom-[calc(var(--tabbar-h)_+_12px)] left-[calc(var(--rail-w)_+_16px)] z-50 flex items-center gap-3 py-2 pr-2 pl-3 md:right-6 md:bottom-6 md:left-auto md:w-[380px]">
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{t("There's a new version of Storm Central. Reload the page to go on.")}</p>
      <Button size="sm" onClick={() => location.reload()}>
        {t("Reload")}
      </Button>
    </div>
  );
}
