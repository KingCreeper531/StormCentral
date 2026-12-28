"use client";

import { useEffect } from "react";
import { useSession } from "@/hooks/queries";
import { syncOnFor } from "@/lib/sync/on";
import { askAgain } from "@/lib/until-there";

/** Keeps settings in step with the account while someone is signed in and has sync on here (lib/sync/client). `on`: false where another window of the app does it. */
export function useSettingsSync(on = true) {
  const userId = useSession().data?.id ?? null;
  useEffect(() => {
    if (!on || !syncOnFor(userId)) return;
    let stop: (() => void) | null = () => {};
    let calledOff = () => {};
    const start = () =>
      void import("@/lib/sync/client").then(
        ({ startSync, stopSync }) => {
          if (!stop) return; // left meanwhile
          stop = stopSync;
          startSync();
        },
        () => {
          if (stop) calledOff = askAgain(start);
        },
      );
    start();
    return () => {
      calledOff();
      stop?.();
      stop = null;
    };
  }, [on, userId]);
}
