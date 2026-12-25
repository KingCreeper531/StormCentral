import { dotIconFor, dotsOf } from "@/lib/weather/dot-icons";

/** The dots of a weather icon in the Dot Matrix themes (weather-icon.tsx draws the frame). */
export const Dots = ({ name }: { name: string }) =>
  dotsOf(dotIconFor(name)).map(([x, y, accent]) => <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.36} fill={accent ? "var(--color-accent)" : "var(--color-ink)"} />);
