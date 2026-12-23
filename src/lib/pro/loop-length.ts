/** The loop lengths Professional mode offers, in frames. */
const FRAME_COUNTS = [6, 8, 10, 12, 16, 20] as const;
/** Nine panels each hold every frame's pictures: a longer loop doesn't fit. */
const MAX_IN_NINE = 8;

/**
 * How many frames the workspace loops, and which lengths this device and layout can play (the toolbar offers only
 * those). A longer one that was saved comes back when there's room for it again.
 */
export function loopLength(saved: number, layout: string, deviceMax: number): { count: number; choices: number[] } {
  const max = layout === "3x3" ? Math.min(deviceMax, MAX_IN_NINE) : deviceMax;
  const choices = FRAME_COUNTS.filter((n) => n <= max);
  return { count: choices.filter((n) => n <= saved).at(-1) ?? choices[0] ?? max, choices };
}
