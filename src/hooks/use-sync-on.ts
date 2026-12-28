/** Whether the settings on this device sync, for the panels that say so. */
import { useSession } from "@/hooks/queries";
import { syncOnFor } from "@/lib/sync/on";
import { useSyncStatus } from "@/lib/sync/status";

/** Whether this device's settings go to the account of whoever is signed in. */
export function useSyncOn(): boolean {
  const userId = useSession().data?.id ?? null;
  // Asked again when syncing starts or stops.
  useSyncStatus((s) => s.state);
  return syncOnFor(userId);
}
