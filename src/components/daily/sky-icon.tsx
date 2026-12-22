"use client";

import { cn } from "@/lib/utils";
import { WeatherIcon } from "../ui/weather-icon";

/** The sun and the moon stand off centre in their files, where the others have a cloud beside them. */
const CENTRE: Record<string, string> = {
  "clear-day": "translate-x-[21%] in-data-[icons=dot]:translate-x-0",
  "clear-night": "-translate-x-[23%] in-data-[icons=dot]:translate-x-0",
};
/** The same weather without the cheerful sun beside it. */
const STERN: Record<string, string> = { "rainy-1-day": "rainy-1", "rainy-2-day": "rainy-2", "scattered-thunderstorms-day": "thunderstorms" };

/** The app's weather icon in a row or column of them: every one in the middle of its place, as wide as `className` says. `stern`: a warning leads the page. */
export function SkyIcon({ name, stern, className, ...rest }: { name: string; stern?: boolean; size?: number; animated?: boolean; label?: string; className?: string }) {
  const shown = (stern && STERN[name]) || name;
  return <WeatherIcon name={shown} fluid className={cn(CENTRE[shown], className)} {...rest} />;
}
