import "server-only";
import { retryOnce } from "../api/http";
import { LIGHTNING_WMS } from "../radar/lightning";
import { decodePng } from "./png";

/**
 * "Is there lightning near this point?" for the web and the Windows app
 * (Android answers natively, in AlertsWorker.java). nowCOAST's strike-density
 * layer is fetched as a small PNG around the point; any visible pixel is a
 * grid cell with strikes in the last 15 minutes.
 */

const SIZE = 64;

export interface AlphaGrid {
  width: number;
  height: number;
  /** One byte per pixel: 0 is transparent. */
  alpha: Uint8Array;
}

/** The alpha of a PNG: palette (with tRNS, which nowCOAST sends), RGBA, grey+alpha, RGB or grey. */
export function decodePngAlpha(png: Uint8Array): AlphaGrid {
  const { width, height, rgba } = decodePng(png);
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
  return { width, height, alpha };
}

/** Distance (km) from the centre to the nearest visible pixel of a grid spanning 2·radiusKm, or null. */
export function nearestLit(grid: AlphaGrid, radiusKm: number): number | null {
  const kmPerPx = (2 * radiusKm) / grid.width;
  let best = Infinity;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (grid.alpha[y * grid.width + x]! < 16) continue;
      const dx = (x + 0.5 - grid.width / 2) * kmPerPx;
      const dy = (y + 0.5 - grid.height / 2) * kmPerPx;
      best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best <= radiusKm ? best : null;
}

/** A square of side 2·radiusKm around a place, for a WMS request in Web Mercator (which stretches by 1/cos(lat)). */
export function boxAround(lat: number, lon: number, radiusKm: number): string {
  const R = 6378137;
  const half = (radiusKm * 1000) / Math.cos((lat * Math.PI) / 180);
  const x = ((lon * Math.PI) / 180) * R;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * R;
  return [x - half, y - half, x + half, y + half].map((v) => v.toFixed(0)).join(",");
}

export function lightningBoxUrl(lat: number, lon: number, radiusKm: number, slot: number): string {
  const bbox = boxAround(lat, lon, radiusKm);
  return (
    `${LIGHTNING_WMS}?service=WMS&version=1.3.0&request=GetMap&layers=ldn_lightning_strike_density&styles=` +
    `&format=image/png&transparent=true&crs=EPSG:3857&width=${SIZE}&height=${SIZE}&bbox=${bbox}&_=${slot}`
  );
}

export async function nearestLightningKm(lat: number, lon: number, radiusKm: number, signal?: AbortSignal): Promise<number | null> {
  // nowCOAST now and then drops the connection or answers with an error page instead of the PNG: one more try.
  const png = await retryOnce(async () => {
    const res = await fetch(lightningBoxUrl(lat, lon, radiusKm, Math.floor(Date.now() / 300_000)), { signal, headers: { Accept: "image/png" } });
    if (!res.ok) throw new Error(`nowCOAST answered ${res.status}`);
    if (!(res.headers.get("content-type") ?? "").includes("image/png")) throw new Error("nowCOAST didn't return an image");
    return new Uint8Array(await res.arrayBuffer());
  });
  return nearestLit(decodePngAlpha(png), radiusKm);
}
