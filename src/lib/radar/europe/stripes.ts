import { EU_SOLID } from "./tiles";

/** Takes the stripes out of one of Europe's pictures (RGBA), which would pass for echoes, and returns 1 for each pixel that had them: no radar looks there. */
export function liftStripes(rgba: Uint8ClampedArray): Uint8Array {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  const blind = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) {
    const alpha = px[i]! >>> 24;
    if (alpha === 0 || alpha >= EU_SOLID) continue;
    blind[i] = 1;
    px[i] = 0;
  }
  return blind;
}
