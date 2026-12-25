"use client";

import { dotIconFor, dotsOf } from "@/lib/weather/dot-icons";

/** The dots of a weather icon, for the grid of 15 x 11 that components/ui/weather-icon draws. */
export function IconDots({ name }: { name: string }) {
  return dotsOf(dotIconFor(name)).map(([x, y, accent]) => <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.36} fill={accent ? "var(--color-accent)" : "var(--color-ink)"} />);
}
