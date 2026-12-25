/** What browsers say about the connection (Safari and Firefox don't). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

/** Someone who saves data, or whose line is slow: they get less at once. */
export const isSlow = (c: Connection | undefined): boolean => !!c?.saveData || /^(slow-)?2g$|^3g$/.test(c?.effectiveType ?? "");

/** Whether somebody has switched on this device's data saver (Chrome and Android say so). A slow line alone isn't that. */
export const dataSaver = (): boolean => typeof navigator !== "undefined" && !!(navigator as Navigator & { connection?: Connection }).connection?.saveData;

/** A slow line or a data saver on this device, now. */
export const slowConnection = (): boolean => typeof navigator !== "undefined" && isSlow((navigator as Navigator & { connection?: Connection }).connection);
