"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";
import { appUpdaterAvailable, checkForUpdate, dismissUpdate, type AvailableUpdate } from "@/lib/native/app-update";
import { buttonClass, IconButton } from "../ui/button";
import { Offer } from "./offer";
import { UpdateButton } from "./update-button";

/**
 * Android app only: offers the newest release when it is newer than the
 * installed app. 0.4.3+ updates in the app (Update); older apps open the APK
 * in the browser, which hands it to the package installer. It can wait, so it
 * covers no warning (./offer).
 */
export function AppUpdate() {
  const t = useT();
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [status, setStatus] = useState<string | null>(null);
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
    <Offer>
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
    </Offer>
  );
}
