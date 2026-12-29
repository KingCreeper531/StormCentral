"use client";

import { Download, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useClearOfWarnings } from "@/hooks/use-clear-of-warnings";
import { useT } from "@/lib/i18n/use-t";
import { appUpdaterAvailable, checkForUpdate, dismissUpdate, type AvailableUpdate } from "@/lib/native/app-update";
import { cn } from "@/lib/utils";
import { buttonClass, IconButton } from "../ui/button";
import { UpdateButton } from "./update-button";

/**
 * Android app only: offers the newest release when it is newer than the
 * installed app. 0.4.3+ updates in the app (Update); older apps open the APK
 * in the browser, which hands it to the package installer. It can wait, so it
 * covers no warning (useClearOfWarnings).
 */
export function AppUpdate() {
  const t = useT();
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const clear = useClearOfWarnings(box);
  const inApp = useSyncExternalStore(
    () => () => {},
    appUpdaterAvailable,
    () => false,
  );

  useEffect(() => {
    let live = true;
    checkForUpdate().then(
      (u) => live && setUpdate(u),
      () => {
        /* offline or rate-limited: try again next launch */
      },
    );
    return () => {
      live = false;
    };
  }, []);

  if (!update) return null;
  const dismiss = () => {
    dismissUpdate(update.version);
    setUpdate(null);
  };

  return (
    <div
      ref={box}
      role="status"
      className={cn("surface fixed right-4 left-[calc(var(--rail-w)_+_16px)] bottom-[calc(var(--tabbar-h)_+_12px)] z-50 flex items-center gap-3 py-2 pr-2 pl-3 md:left-auto md:right-6 md:bottom-6 md:w-[380px]", !clear && "invisible")}
    >
      <Download className="size-4 shrink-0 text-ink-3" aria-hidden />
      <p className="min-w-0 flex-1 text-[0.8125rem] text-ink-2" aria-live="polite">
        {status ??
          // The app name and version stay bold wherever the language puts them in the sentence.
          t("{app} is available.")
            .split(/(\{app\})/)
            .map((part, i) =>
              part === "{app}" ? (
                <span key={i} className="font-medium text-ink">
                  Storm Central {update.version}
                </span>
              ) : (
                part
              ),
            )}
      </p>
      {inApp ? (
        <UpdateButton version={update.version} onStatus={setStatus} />
      ) : (
        <a href={update.apkUrl} className={buttonClass("primary", "sm")}>
          {t("Download")}
        </a>
      )}
      <IconButton label={t("Dismiss")} size="sm" onClick={dismiss}>
        <X className="size-4" aria-hidden />
      </IconButton>
    </div>
  );
}
