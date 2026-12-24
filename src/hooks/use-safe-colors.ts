"use client";

import { useSyncExternalStore } from "react";
import { useAppStore } from "@/store/app-store";

let able: boolean | undefined;

/** Whether pictures can be read and repainted here. Some browsers can't draw off screen, or (to stop tracking) change what is read back. */
function canRecolor(): boolean {
  if (able === undefined) {
    able = false;
    try {
      const c = typeof Worker === "undefined" ? null : new OffscreenCanvas(16, 16).getContext("2d", { willReadFrequently: true });
      if (c) {
        const wrote = new ImageData(16, 16);
        for (let i = 0; i < wrote.data.length; i++) wrote.data[i] = i % 4 === 3 ? 255 : (i * 37) % 256;
        c.putImageData(wrote, 0, 0);
        const read = c.getImageData(0, 0, 16, 16).data;
        // A shade off is the same colour to the scale.
        able = wrote.data.every((v, i) => Math.abs(v - read[i]!) <= 2);
      }
    } catch {
      /* the colours as they come, then */
    }
  }
  return able;
}

const never = () => () => {};

/** Whether this browser can show radar pictures in other colours than they come in. */
export const useCanRecolor = () => useSyncExternalStore(never, canRecolor, () => true);

/** Whether reflectivity is in the colour-blind safe colours: switched on, and possible here. The pictures and their legend both go by this. */
export function useSafeColors(): boolean {
  const on = useAppStore((s) => s.radar.safeColors);
  return useCanRecolor() && on;
}
