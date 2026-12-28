/** The snow layer's key. */
import { type SnowThreshold } from "../setting-values";
import type { SnowSource, SnowLegendItem } from "./snow";

/** The service's legend, all layers (one request answers every threshold and day). */
export const snowLegendUrl = (src: SnowSource) => `${src.service}/legend?f=json`;

interface ArcLegend {
  layers?: { layerId?: number; legend?: { label?: string; imageData?: string; contentType?: string }[] }[];
}

/** The key for one layer out of an ArcGIS `/legend?f=json` answer. Entries without a picture are left out. */
export function parseSnowLegend(json: unknown, layer: number): SnowLegendItem[] {
  const layers = (json as ArcLegend | null)?.layers;
  if (!Array.isArray(layers)) return [];
  const entries = layers.find((l) => l?.layerId === layer)?.legend;
  if (!Array.isArray(entries)) return [];
  const out: SnowLegendItem[] = [];
  for (const e of entries) {
    if (typeof e?.imageData !== "string" || !/^[A-Za-z0-9+/=]+$/.test(e.imageData)) continue;
    const type = typeof e.contentType === "string" && /^image\/[a-z0-9.+-]+$/.test(e.contentType) ? e.contentType : "image/png";
    out.push({ label: typeof e.label === "string" ? e.label.trim() : "", image: `data:${type};base64,${e.imageData}` });
  }
  return out;
}

/** A WPC threshold in the person's units: "4 in", or "10 cm" (WPC's are whole inches, rounded). */
export function snowThresholdLabel(inches: SnowThreshold, metric: boolean): string {
  return metric ? `${Math.round(inches * 2.54)} cm` : `${inches} in`;
}
