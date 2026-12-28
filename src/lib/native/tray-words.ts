/**
 * What the desktop app's tray icon says: the page works it out while it's there (components/shell/desktop-tray), and the
 * watcher while the page is put away (native/desktop/watch.ts).
 */
import { alertCategory, alertMatchesLevel } from "../alerting/engine";
import { clockFromIso, clockOf, endBy, formatTemp, untilBy } from "../alerting/format";
import { hasEnded } from "../alerts";
import { openEnded, startsAt } from "../alert-when";
import { begunFirst } from "../alert-when-line";
import type { WeatherAlert } from "../api/types";
import type { Translator } from "../i18n/core";
import { nameAlone } from "../i18n/name-alone";
import { isTornadoNow } from "../warning-advice";
import { convertTemp, type TempUnit } from "../weather/units";
import { describeCode } from "../weather/wmo";

/** Keeps the tooltip inside Windows' 127-character limit. */
const MAX_PLACE = 80;

/** red: tornado and emergencies; orange: other warnings. */
export type Badge = "red" | "orange";

export interface TrayWords {
  text: string;
  tooltip: string;
  /** For the icon: the rounded temperature in at most 3 characters ("76", "-4", "104"), or null if it doesn't fit or isn't known. */
  label: string | null;
  badge: Badge | null;
}

function iconLabel(tempC: number, unit: TempUnit): string | null {
  const v = Math.round(convertTemp(tempC, unit));
  const s = String(v); // String(-0) is "0"
  return s.length <= 3 ? s : null;
}

/** The most serious active warning at the location, if any (a tornado that is there first, then emergencies). */
export function topWarning(alerts: readonly WeatherAlert[] | undefined, now: number): { alert: WeatherAlert; badge: Badge } | null {
  const active = (alerts ?? []).filter((a) => alertMatchesLevel(a, "warnings") && !hasEnded(a, now));
  if (!active.length) return null;
  const rank = (a: WeatherAlert) => (isTornadoNow(a) ? 4 : a.tags.some((t) => /EMERGENCY/.test(t)) ? 3 : alertCategory(a.event) === "tornado" ? 2 : 1);
  const alert = [...active].sort((a, b) => rank(b) - rank(a) || b.rank - a.rank || begunFirst(now)(a, b))[0]!;
  return { alert, badge: rank(alert) >= 2 ? "red" : "orange" };
}

export function trayWords({ place, tempC, code, warning, now, unit, h24, t }: {
  place: { name: string; lat: number; lon: number };
  tempC: number | null;
  code: number | null;
  warning: ReturnType<typeof topWarning>;
  now: number;
  unit: TempUnit;
  h24: boolean;
  t: Translator;
}): TrayWords {
  const badge = warning?.badge ?? null;
  const lead = warning ? `${until(warning.alert, place, now, h24, t)}\n` : "";
  const placeName = place.name === "My location" ? t(place.name) : place.name;
  const room = MAX_PLACE - Math.max(0, lead.length - 40);
  const name = placeName.length > room ? `${placeName.slice(0, room - 1)}…` : placeName;
  if (tempC == null) return { text: "", tooltip: lead + name, label: null, badge };
  const condition = t(describeCode(code).label);
  const temp = formatTemp(tempC, unit);
  return { text: temp, tooltip: `${lead}${name}: ${temp}${condition !== "—" ? `, ${condition.toLowerCase()}` : ""}`, label: iconLabel(tempC, unit), badge };
}

/** "Tornado Warning until 4:30 PM", as the notifications say it (alerting/engine, alerting/canada-words). */
function until(a: WeatherAlert, place: { lat: number; lon: number }, now: number, h24: boolean, t: Translator): string {
  const clock = (iso: string) => ((a.source ?? "nws") === "nws" ? clockOf(place) : clockFromIso(iso));
  const event = nameAlone(a, t);
  if (startsAt(a, now) != null) return t("{event} from {start}", { event, start: untilBy(clock(a.onset!), Date.parse(a.onset!), now, t.lang, h24) });
  if (openEnded(a)) return t("{event} until further notice", { event });
  const end = a.ends ?? a.expires;
  return t("{event} until {time}", { event, time: endBy(clock(end), Date.parse(end), now, t.lang, h24) });
}
