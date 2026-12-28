/**
 * Map style presets (lib/map/style.ts): a few built in (preset-list.ts), the person's own
 * (saved by name on the device), and share codes that carry a style in a
 * link (`?mapstyle=…`) or as text to paste. A code only holds what differs
 * from the default, as JSON in base64url, and everything read from one goes
 * through `normalizeMapStyle`.
 */
import { DEFAULT_MAP_STYLE, normalizeMapStyle, type MapStyle } from "./style";

export interface MapPreset {
  id: string;
  name: string;
  style: MapStyle;
}

export const LIMITS = { saved: 20, name: 40, code: 2000 } as const;

/** A name for people to see: plain text, trimmed, at most 40 characters. */
export const cleanName = (name: unknown) =>
  String(name ?? "")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIMITS.name);

const fromBase64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** A style and name from a share code (or a whole link holding one), or null when it isn't one. */
export function decodeStyle(input: string): { name: string; style: MapStyle } | null {
  let code = input.trim();
  const inLink = code.match(/[?&#]mapstyle=([\w-]+)/);
  if (inLink) code = inLink[1]!;
  if (!code || code.length > LIMITS.code || !/^[\w-]+$/.test(code)) return null;
  try {
    const raw = JSON.parse(fromBase64Url(code)) as { v?: unknown; n?: unknown; s?: unknown };
    if (raw?.v !== 1 || typeof raw.s !== "object" || raw.s === null) return null;
    return { name: cleanName(raw.n) || "Shared style", style: normalizeMapStyle({ ...DEFAULT_MAP_STYLE, streetLines: undefined, ...(raw.s as object) }) };
  } catch {
    return null;
  }
}

/** Saved presets from storage made safe: known shapes, plain names, at most 20. */
export function cleanPresets(raw: unknown): MapPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: MapPreset[] = [];
  for (const p of raw.slice(0, LIMITS.saved) as Partial<MapPreset>[]) {
    if (!p || typeof p !== "object") continue;
    const name = cleanName(p.name);
    if (!name) continue;
    out.push({
      id: typeof p.id === "string" && /^[\w-]{1,40}$/.test(p.id) ? p.id : `mp-${Math.random().toString(36).slice(2, 10)}`,
      name,
      style: normalizeMapStyle(p.style),
    });
  }
  return out;
}
