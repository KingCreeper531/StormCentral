/**
 * Whether someone may pay for what's loaded: big downloads then wait to be
 * asked for. Browsers say little about it, and Safari and Firefox nothing;
 * without a word it counts as free.
 */
interface Connection {
  saveData?: boolean;
  type?: string;
  effectiveType?: string;
}

export function isMetered(connection: Connection | undefined = typeof navigator === "undefined" ? undefined : (navigator as { connection?: Connection }).connection): boolean {
  // A slow connection isn't always a paid one, but tens of megabytes are too much for it just as well.
  return !!connection && (!!connection.saveData || connection.type === "cellular" || /^(slow-)?2g$|^3g$/.test(connection.effectiveType ?? ""));
}
