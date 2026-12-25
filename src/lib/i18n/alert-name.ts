import { calledEvent } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import type { Translator } from "./core";
import type { Lang } from "./lang";
import { eventName } from "./nws-events";

type Named = Pick<WeatherAlert, "event" | "tags">;

/**
 * The name of an alert wherever one is shown, in `lang`: an emergency by that name, though it's sent as a warning. Never
 * `eventName(lang, a.event)`: the same warning would be an emergency in one place and only a warning in another.
 */
export const alertName = (lang: Lang, a: Named): string => eventName(lang, calledEvent(a));

/** The tags to show beside that name: not the one it says already. */
export const tagsBeside = (a: Named): string[] => a.tags.filter((tag) => tag !== calledEvent(a).toUpperCase());

/**
 * The name on a line that says nothing else of how bad it is: "Tornado Warning: particularly dangerous situation". In
 * full, as hardly anybody knows "PDS". An emergency's name says enough.
 */
export function nameInFull(a: Named, t: Translator): string {
  const name = alertName(t.lang, a);
  return a.tags.includes("PDS") && !a.tags.some((tag) => / EMERGENCY$/.test(tag)) ? `${name}: ${t("particularly dangerous situation")}` : name;
}

/** The name where nothing else is said of it: one of Canada's with its color, which counts there more than its name. "Red: Rainfall Warning". */
export function nameAlone(a: Named & Partial<Pick<WeatherAlert, "source" | "severity">>, t: Translator): string {
  const color = canadaColor(a);
  return color ? t("{color}: {event}", { color: t(color), event: alertName(t.lang, a) }) : alertName(t.lang, a);
}
