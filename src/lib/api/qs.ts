/**
 * Query string from a flat record (arrays become comma lists). Built by hand
 * rather than with URLSearchParams, which the Android background runner's
 * JavaScript engine doesn't provide.
 */
export function qs(params: Record<string, string | number | boolean | undefined | null | readonly (string | number)[]>) {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(Array.isArray(v) ? v.join(",") : String(v))}`);
  }
  return parts.join("&");
}
