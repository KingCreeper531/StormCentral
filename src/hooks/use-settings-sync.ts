"use client";

import { useEffect } from "react";
import { useSession } from "@/hooks/queries";
import { startSync, stopSync, syncOnFor, useSyncStatus } from "@/lib/sync/client";

/** Whether this device's settings go to the account of whoever is signed in. */
export function useSyncOn(): boolean {
  const userId = useSession().data?.id ?? null;
  // Asked again when syncing starts or stops.
  useSyncStatus((s) => s.state);
  return syncOnFor(userId);
}

/** Keeps settings in step with the account while someone is signed in and has sync on here (lib/sync/client). */
export function useSettingsSync() {
  const userId = useSession().data?.id ?? null;
  useEffect(() => {
    if (!syncOnFor(userId)) return;
    startSync();
    return stopSync;
  }, [userId]);
}
