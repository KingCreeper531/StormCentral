/**
 * Air-quality and pollen categorisation.
 *  - US AQI: EPA Technical Assistance Document (2024 PM2.5 revision colours).
 *  - Pollen: US National Allergy Bureau (NAB) grains/m³ scales.
 */

export interface AqiCategory {
  level: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  short: string;
  /** Official EPA swatch — used for map/heat fills, never for text. */
  color: string;
}

export const US_AQI_CATEGORIES: readonly (AqiCategory & { max: number })[] = [
  { level: 0, max: 50, label: "Good", short: "Good", color: "#00e400" },
  { level: 1, max: 100, label: "Moderate", short: "Moderate", color: "#ffff00" },
  { level: 2, max: 150, label: "Unhealthy for Sensitive Groups", short: "Sensitive groups", color: "#ff7e00" },
  { level: 3, max: 200, label: "Unhealthy", short: "Unhealthy", color: "#ff0000" },
  { level: 4, max: 300, label: "Very Unhealthy", short: "Very Unhealthy", color: "#8f3f97" },
  { level: 5, max: Number.POSITIVE_INFINITY, label: "Hazardous", short: "Hazardous", color: "#7e0023" },
];

export function usAqiCategory(aqi: number | null | undefined): AqiCategory | null {
  if (aqi == null || !Number.isFinite(aqi)) return null;
  return US_AQI_CATEGORIES.find((c) => aqi <= c.max) ?? US_AQI_CATEGORIES[5]!;
}

export type PollenType = "alder" | "birch" | "olive" | "grass" | "mugwort" | "ragweed";
export type PollenGroup = "tree" | "grass" | "weed";

export type PollenLevel = "none" | "low" | "moderate" | "high" | "very high";
