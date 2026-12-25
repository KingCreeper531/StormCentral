/** What a range ring says. */
import { MIN_PATH_KT } from "./storm-path-rules";

/** A bearing as the map tools write it: whole degrees, 0–359. */
export const bearingLabel = (deg: number) => `${Math.round(((deg % 360) + 360) % 360) % 360}°`;

/** Minutes for a storm moving at `speedKt` to cover `km`; null when it's barely moving. */
export function minutesToCover(km: number, speedKt: number | null | undefined): number | null {
  if (speedKt == null || !(speedKt >= MIN_PATH_KT) || !Number.isFinite(km)) return null;
  return (km / (speedKt * 1.852)) * 60;
}
