/** What browsers say about the connection (Safari and Firefox don't). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

/** Someone who saves data, or whose line is slow: they get less at once. */
export const isSlow = (c: Connection | undefined): boolean => !!c?.saveData || /^(slow-)?2g$|^3g$/.test(c?.effectiveType ?? "");

/** The same for this device, now. */
export const slowConnection = (): boolean => typeof navigator !== "undefined" && isSlow((navigator as Navigator & { connection?: Connection }).connection);
