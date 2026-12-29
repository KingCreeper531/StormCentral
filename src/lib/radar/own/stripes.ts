import { FAR, SOLID } from "./tiles";

/** What `liftStripes` found out about a pixel. */
export const [BLIND, FAR_AWAY] = [1, 2];

/** Takes out of one of our own pictures (tiles.ts) (RGBA) what would pass for echoes, and returns for each pixel whether no radar looks there (BLIND) or only one far away (FAR_AWAY). */
export function liftStripes(rgba: Uint8ClampedArray): Uint8Array {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  const marks = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) {
    const alpha = px[i]! >>> 24;
    if (alpha === 0 || alpha >= SOLID) continue;
    marks[i] = alpha <= FAR ? FAR_AWAY : BLIND;
    px[i] = 0;
  }
  return marks;
}
