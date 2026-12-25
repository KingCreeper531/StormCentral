/** Which scans NOAA has: for the feed. */
import { type NoaaLayer, NOAA_GEOSERVER } from "./noaa";

export const noaaCapabilitiesUrl = (l: Pick<NoaaLayer, "workspace" | "layer">) =>
  `${NOAA_GEOSERVER}/${l.workspace}/${l.layer}/ows?service=WMS&version=1.3.0&request=GetCapabilities`;
const PERIOD = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/;
/**
 * Times from a WMS capabilities document's time dimension, oldest first.
 * GeoServer writes either a list ("t1,t2,…") or intervals ("start/end/PT2M").
 */
export function parseTimeDimension(xml: string, maxTimes = 400): string[] {
  const m = xml.match(/<Dimension[^>]*name="time"[^>]*>([^<]*)<\/Dimension>/i) ?? xml.match(/<Extent[^>]*name="time"[^>]*>([^<]*)<\/Extent>/i);
  if (!m) return [];
  const out = new Set<number>();
  for (const part of m[1]!.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [a, b, period] = part.split("/");
    const start = Date.parse(a!);
    if (!Number.isFinite(start)) continue;
    if (!b || !period) {
      out.add(start);
      continue;
    }
    const end = Date.parse(b);
    const pm = period.match(PERIOD);
    const step = pm ? ((Number(pm[1] ?? 0) * 60 + Number(pm[2] ?? 0)) * 60 + Number(pm[3] ?? 0)) * 1000 : 0;
    if (!Number.isFinite(end) || step <= 0) {
      out.add(start);
      continue;
    }
    // Only the newest steps of a long interval matter.
    for (let t = Math.max(start, end - step * maxTimes); t <= end; t += step) out.add(t);
  }
  return [...out]
    .sort((x, y) => x - y)
    .slice(-maxTimes)
    .map((t) => new Date(t).toISOString());
}
