import { useEffect } from "react";
import { useLoopMaybe } from "./loop-context";

/**
 * Tells whether old radar is on the map in gray (lib/radar/last-loop). A part of its own: the loop changes with every
 * frame, and who asks shouldn't be drawn again for each. What else is gray on the map, snow, city lights or mountains,
 * would pass for old rain then.
 */
export function GrayRadar({ tell }: { tell: (gray: boolean) => void }) {
  const gray = useLoopMaybe()?.loop.old?.look === "gray";
  useEffect(() => tell(gray), [gray, tell]);
  return null;
}
