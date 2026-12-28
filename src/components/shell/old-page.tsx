"use client";

import { X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { whenStillOld } from "@/lib/newer-version";
import { page } from "@/lib/old-page";
import { slabLevel } from "@/lib/warning-advice";
import { Button, IconButton } from "../ui/button";

/** Put off by whoever sees it, it comes again: the page may not be able to tell of a warning. */
const AGAIN_MS = 30 * 60_000;

/**
 * "There's a new version", for a page so old that parts of it can't be had any more: its notifications may never have
 * begun, and nothing said so. Not beside a warning to act on, unless the page can't say that one, nor where a part of the page says the same itself, nor on air. Every page fetches this early on (app/providers), for its
 * own file would be gone too.
 */
export function OldPage() {
  const [late, setLate] = useState(false);
  useEffect(() => whenStillOld(() => setLate(true)), []);
  const off = () => {
    setLate(false);
    setTimeout(setLate, AGAIN_MS, true);
  };
  return late ? <Notice onClose={off} /> : null;
}

const hasBar = () => page.warned === true;
const eachSecond = (look: () => void) => {
  const timer = setInterval(look, 1_000);
  return () => clearInterval(timer);
};

function Notice({ onClose }: { onClose: () => void }) {
  const t = useT();
  // The page's own bar knows of more than this place's list: Canada's, and a tornado's right beside the place.
  const barred = useSyncExternalStore(eachSecond, hasBar, hasBar);
  const here = useAlertsHere().some((a) => slabLevel(a));
  const warned = here || barred;
  if ((warned && !page.cannotWarn) || /^\/(broadcast|pro-window)/.test(location.pathname)) return null;
  return (
    <div role="status" className="surface fixed [body:has([data-says-old])_&]:hidden right-4 bottom-[calc(var(--tabbar-h)_+_12px)] left-[calc(var(--rail-w)_+_16px)] z-50 flex items-center gap-3 py-2 pr-2 pl-3 md:right-6 md:bottom-6 md:left-auto md:w-[380px]">
      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{warned ? t("A warning is in effect here, and this page can't show it. Reload the page.") : t("There's a new version of Storm Central. Reload the page to go on.")}</p>
      <Button size="sm" onClick={() => location.reload()}>
        {t("Reload")}
      </Button>
      <IconButton size="sm" label={t("Close")} onClick={onClose}>
        <X className="size-4" aria-hidden />
      </IconButton>
    </div>
  );
}
