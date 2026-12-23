"use client";

import { useHotkeys } from "@/hooks/use-hotkeys";
import { useAirStore } from "@/store/air-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { PARTS, toggleBare, toggleDrawing, toggleHeld, togglePart, togglePlaying, useDeskUi } from "./desk-ui";
import { toggleNoWarning } from "./lead-controls";
import { stepScene, toggleTour } from "./use-scenes";

export interface AirKeysDo {
  /** False in the Pro view: scenes, scans, layers and drawings are the radar map's. */
  map: boolean;
  fullScreen: () => void;
  saveScene?: () => void;
  exportVideo?: () => void;
  stepScan?: (by: 1 | -1) => void;
}

/** What each key does. */
export function airKeys({ map, fullScreen, saveScene, exportVideo, stepScan }: AirKeysDo): Record<string, () => void> {
  const { openPanel } = useDeskUi.getState();
  return {
    ...Object.fromEntries(PARTS.filter((p) => map || !p.map).map(({ part, key }) => [key, () => togglePart(part)])),
    x: toggleBare,
    0: toggleNoWarning,
    f: fullScreen,
    m: () => openPanel("ticker"),
    ...(map && {
      h: toggleHeld,
      " ": togglePlaying,
      ArrowLeft: () => stepScan?.(-1),
      ArrowRight: () => stepScan?.(1),
      PageDown: () => stepScene(1),
      PageUp: () => stepScene(-1),
      t: toggleTour,
      s: () => saveScene?.(),
      d: toggleDrawing,
      l: () => openPanel("layers"),
      e: () => exportVideo?.(),
      ...Object.fromEntries(
        Array.from({ length: 9 }, (_, i) => [
          String(i + 1),
          () => {
            const scene = useBroadcastStore.getState().scenes[i];
            if (scene) useAirStore.getState().goScene(scene.id);
          },
        ]),
      ),
    }),
  };
}

/** A held key repeats: only stepping through the scans goes on. */
const REPEATS = new Set(["ArrowLeft", "ArrowRight"]);

/**
 * The keys of the controls, each written on the button that does the same.
 * They rest while someone draws, types, or has a page or a question open that
 * needs the keyboard. None of them ends the broadcast or leaves the page: a
 * key pressed by mistake can never do that.
 */
export function useAirKeys({ on = true, ...does }: AirKeysDo & { on?: boolean }) {
  const drawing = useDrawStore((s) => s.open);
  const question = useDeskUi((s) => s.question);
  useHotkeys(
    Object.fromEntries(
      Object.entries(airKeys(does)).map(([key, run]) => [
        key,
        (e: KeyboardEvent) => {
          // Shift and an arrow turn the map in 3D.
          if (e.altKey || (e.shiftKey && key.startsWith("Arrow")) || (e.repeat && !REPEATS.has(key))) return;
          e.preventDefault();
          run();
        },
      ]),
    ),
    on && !drawing && !question,
  );
}
