

const DAY = 86_400;
/** Whether the sun stays down or up all of a day, by its seconds of daylight: weeks of it in the far north of Alaska and Canada. */
export const sunAllDay = (seconds: number | null | undefined): "down" | "up" | null => (seconds == null ? null : seconds < 60 ? "down" : seconds > DAY - 60 ? "up" : null);
