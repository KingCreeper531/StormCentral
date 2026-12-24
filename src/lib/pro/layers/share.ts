/**
 * A link that holds a layer: its code in the part of the address behind `#`,
 * which browsers don't send to any server. Only the code is in it, never whose
 * it is or where they are.
 *
 *     https://…/?mode=professional#layer=1.<the code>.<a checksum>
 *
 * What a link holds can come from anyone. It's only ever text here: the layer
 * worker reads it like any code (compile.ts), with every limit, and nothing is
 * saved until the person who opened it says so.
 */
import { LIMITS } from "./model";
import { hiddenAt, tidyCode } from "./text";

const VERSION = 1;
const KEY = "layer";
/** A character takes three bytes at most, as code counts them, and three bytes take four characters. */
const MOST = LIMITS.code * 4 + 4;

/** Tells a link that lost its end on the way from one that's whole (FNV-1a). It's no protection. */
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** What goes behind the `#`. */
export function layerHash(code: string): string {
  const tidy = tidyCode(code);
  const bytes = String.fromCharCode(...new TextEncoder().encode(tidy));
  return `${KEY}=${VERSION}.${btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}.${checksum(tidy)}`;
}

/** The link to a layer. `origin`: where the app is, like `https://example.com`. */
export const layerLink = (code: string, origin: string) => `${origin}/?mode=professional#${layerHash(code)}`;

export type LinkProblem =
  /** Part of it is missing, or something changed it. */
  | "damaged"
  /** It comes from a newer version of the app. */
  | "newer"
  /** It holds something that no layer can have. */
  | "refused";

/** The code in an address's `#…`; null when there's no layer in it. */
export function readLayerHash(hash: string): { code: string } | { problem: LinkProblem } | null {
  const at = /^#?layer=/.exec(hash);
  if (!at) return null;
  const rest = hash.slice(at[0].length);
  const version = /^(\d{1,4})\./.exec(rest);
  if (!version) return { problem: "damaged" };
  if (Number(version[1]) > VERSION) return { problem: "newer" };
  const body = rest.slice(version[0].length);
  if (body.length > MOST + 16) return { problem: "refused" };
  const parts = /^([A-Za-z0-9_-]+)\.([0-9a-z]{1,7})$/.exec(body);
  if (!parts) return { problem: "damaged" };
  let code: string;
  try {
    const bytes = atob(parts[1]!.replaceAll("-", "+").replaceAll("_", "/"));
    code = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
  } catch {
    return { problem: "damaged" };
  }
  if (checksum(code) !== parts[2]) return { problem: "damaged" };
  // Links made here hold tidy code. One that doesn't was put together by hand.
  if (!code.trim() || code.length > LIMITS.code || hiddenAt(code) >= 0 || tidyCode(code) !== code) return { problem: "refused" };
  return { code };
}
