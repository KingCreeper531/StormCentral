import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { sameText } from "./google";

/**
 * A browser that was signed in to an account keeps a mark of that, also after signing out: a random number, sealed with a
 * key of the account's own. It says nothing about whose it is, and opens nothing. All it's good for is asking for a mail
 * when others have used up what anybody may ask for (server/mail-share.ts). A reset changes the key: a thief's mark is
 * worthless from then on.
 */
export const MARK_COOKIE = "sc_known";
export const MARK_MINUTES = 365 * 24 * 60;

const seal = (key: string, device: string) => createHmac("sha256", key).update(`storm central: known device ${device}`).digest("base64url");
export const newDeviceKey = () => randomBytes(32).toString("base64url");
export function newMark(key: string): string {
  const device = randomBytes(16).toString("base64url");
  return `${device}.${seal(key, device)}`;
}

/** Which of an account's devices a mark is, or null: another account's, made up, or from before a reset. */
export function deviceOf(mark: string | undefined, key: string | null): string | null {
  const [device, sealed, more] = (mark ?? "").split(".");
  if (!key || !device || !sealed || more !== undefined || mark!.length > 200) return null;
  return sameText(sealed, seal(key, device)) ? device : null;
}
