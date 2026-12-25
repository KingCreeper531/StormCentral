import type { WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { alertName } from "./alert-name";
import type { Translator } from "./core";

/** The name where nothing else is said of it: one of Canada's with its color, which counts there more than its name. "Red: Rainfall Warning". */
export function nameAlone(a: Pick<WeatherAlert, "event" | "tags"> & Partial<Pick<WeatherAlert, "source" | "severity">>, t: Translator): string {
  const color = canadaColor(a);
  return color ? t("{color}: {event}", { color: t(color), event: alertName(t.lang, a) }) : alertName(t.lang, a);
}
