"use client";

import { useEffect } from "react";
import { useSession } from "@/hooks/queries";
import { syncOnFor, useSyncStatus } from "@/lib/sync/on";

/** With no connection the sync's code is asked for again after this. */
const AGAIN_MS = 10_000;

/** Whether this device's settings go to the account of whoever is signed in. */
export function useSyncOn(): boolean {
  const userId = useSession().data?.id ?? null;
  // Asked again when syncing starts or stops.
  useSyncStatus((s) => s.state);
  return syncOnFor(userId);
}

/** Keeps settings in step with the account while someone is signed in and has sync on here (lib/sync/client). `on`: false where another window of the app does it. */
export function useSettingsSync(on = true) {
  const userId = useSession().data?.id ?? null;
  useEffect(() => {
    if (!on || !syncOnFor(userId)) return;
    let stop: (() => void) | null = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () =>
      void import("@/lib/sync/client").then(
        ({ startSync, stopSync }) => {
          if (!stop) return; // left meanwhile
          stop = stopSync;
          startSync();
        },
        () => {
          if (stop) timer = setTimeout(start, AGAIN_MS);
        },
      );
    start();
    return () => {
      clearTimeout(timer);
      stop?.();
      stop = null;
    };
  }, [on, userId]);
}
