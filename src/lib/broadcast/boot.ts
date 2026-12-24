/** Where Broadcast mode's settings are saved (store/broadcast-store), and their version. */
export const BROADCAST_KEY = "stormcentral:broadcast:v1";
export const BROADCAST_VERSION = 1;

/** Whether the saved settings say that the app opens in Broadcast mode: read here, so that not every page loads all of them for it. */
export function savedBoot(saved: string | null): boolean {
  try {
    const s = JSON.parse(saved ?? "null") as { state?: { boot?: unknown }; version?: number } | null;
    return s?.version === BROADCAST_VERSION && s.state?.boot === true;
  } catch {
    return false;
  }
}
