/** What the weather service's offices write, read: one file for the page to fetch (flood-part). */
import type { WeatherAlert } from "./api/types";
import type { Translator } from "./i18n/core";
import { statementAbout } from "./statement-headline";

export { gaugeOf, riverOf, underName, withRiver } from "./rivers";

/** What a statement is about, for its line in a list, in the office's English. */
export function statementMeaning(a: Pick<WeatherAlert, "event"> & Partial<Pick<WeatherAlert, "headline" | "description" | "areaDesc">>, t: Translator): string | null {
  const about = statementAbout({ headline: null, description: "", areaDesc: "", ...a });
  return about && t.lang !== "en" ? `${t("In English:")} ${about}` : about;
}
