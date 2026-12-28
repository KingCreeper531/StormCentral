/**
 * What to do, for the leading warning on air: a fixed line per kind of
 * warning. It stands under the National Weather Service's name, so every line
 * is the NWS's own wording, shortened but never made up, and never worked out
 * from the storm. Change one only together with its source (read December
 * 2026):
 *
 *  - WEA: the NWS's messages for phones, in English and in Spanish,
 *    https://www.weather.gov/wrn/wea360
 *  - The "precautionary/preparedness actions" in the warnings themselves,
 *    from IEM's archive (mesonet.agron.iastate.edu/wx/afos): TORJKL May 16,
 *    2025, SVRSJU Oct 5, 2025, FFWEWX Jul 4, 2025, and in Spanish by NWS San
 *    Juan SVRSPN Jun 2, 2024 and FFWSPN Mar 13, 2025.
 *
 * The Spanish (es/radar.ts) is the NWS's Spanish text for the same warning,
 * with the accents its plain-letter messages leave out.
 */
import type { WeatherAlert } from "../api/types";
import type { Translator } from "../i18n/core";

export interface AirAdvice {
  /** In bold, first. */
  lead: string;
  rest: string;
}

type AdviceKind = "tornado" | "wind" | "severe" | "destructive" | "flood" | "floodEmergency";

/** English, which is also the key of the Spanish. */
export const AIR_ADVICE: Readonly<Record<AdviceKind, AirAdvice>> = {
  // TOR: "TAKE COVER NOW! Move to a basement or an interior room on the lowest floor of a sturdy building."
  // WEA: "Busque refugio ahora en un sotano o en el interior de un cuarto en el nivel mas bajo de un edificio seguro."
  tornado: { lead: "Take cover now!", rest: "Move to a basement or an interior room on the lowest floor." },
  // WEA: "Take cover NOW in an interior room of a sturdy building, away from windows."
  // WEA: "Busque refugio ahora." and "Moverse INMEDIATAMENTE al interior del edificio, alejado de ventanas." It leaves out the room and "sturdy": ours is its English, word for word.
  wind: { lead: "Take cover now!", rest: "Move to an interior room of a sturdy building, away from windows." },
  // SVR: "For your protection move to an interior room on the lowest floor of a building."
  // SVRSPN: "Para su protección, muévase a una habitación interior en el piso más bajo de un edificio."
  severe: { lead: "For your protection", rest: "move to an interior room on the lowest floor of a building." },
  // WEA (sent only for destructive storms): "Take shelter in a sturdy building, away from windows."
  // WEA: "Tome refugio en un edificio, alejado de las ventanas." With "sólido" as in its English: a mobile home is no shelter.
  destructive: { lead: "Take shelter", rest: "in a sturdy building, away from windows." },
  // FFW: "Turn around, don't drown when encountering flooded roads."
  // FFWSPN: "Vire, no se ahogue cuando se encuentre con carreteras inundadas."
  flood: { lead: "Turn around, don't drown", rest: "when encountering flooded roads." },
  // FFW: "Move to higher ground now. Act quickly to protect your life."
  // WEA: "Muévase ahora a un lugar alto" (tsunami) is the NWS's Spanish for the lead. The rest is ours, word for word: its nearest, "Su vida esta en peligro" (tornado emergency), says more than the English.
  floodEmergency: { lead: "Move to higher ground now.", rest: "Act quickly to protect your life." },
};

function adviceKind(a: Pick<WeatherAlert, "event" | "tags">): AdviceKind {
  switch (a.event) {
    case "Extreme Wind Warning":
      return "wind";
    case "Severe Thunderstorm Warning":
      return a.tags.includes("DESTRUCTIVE") ? "destructive" : "severe";
    case "Flash Flood Warning":
      return a.tags.includes("FLASH FLOOD EMERGENCY") ? "floodEmergency" : "flood";
    default:
      return "tornado";
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The hail sizes the NWS names, in inches (https://www.weather.gov/media/lsx/wcm/Hail_Size_Chart.pdf). */
const HAIL_NAMES: readonly (readonly [number, string])[] = [
  [0.75, "penny size hail"],
  [0.88, "nickel size hail"],
  [1, "quarter size hail"],
  [1.25, "half dollar size hail"],
  [1.5, "ping pong ball size hail"],
  [1.75, "golf ball size hail"],
  [2, "hen egg size hail"],
  [2.5, "tennis ball size hail"],
  [2.75, "baseball size hail"],
  [3, "tea cup size hail"],
  [4, "grapefruit size hail"],
  [4.5, "softball size hail"],
];

/** "60 mph wind and quarter size hail.", from the warning's own tags; null when it has neither. */
export function hazardLine(a: Pick<WeatherAlert, "hazards">, t: Translator): string | null {
  const mph = /^\s*(\d+)\s*mph/i.exec(a.hazards.maxWind ?? "")?.[1];
  const inches = Number(a.hazards.maxHail);
  const named = inches >= 0.75 ? HAIL_NAMES.find(([size]) => Math.abs(size - inches) < 0.01)?.[1] : undefined;
  const hail = named ? t(named) : inches >= 0.75 ? t("{n} inch hail", { n: inches.toLocaleString(t.locale) }) : null;
  const wind = mph ? t("{n} mph wind", { n: mph }) : null;
  const both = wind && hail ? t("{list} and {last}", { list: wind, last: hail }) : (wind ?? hail);
  return both ? `${capital(both)}.` : null;
}

/**
 * The words under a leading warning. A severe thunderstorm warning first says what the storm brings, from its own tags.
 * `flooding`: a flash flood warning covers the same ground. A tornado's line then leaves the basement out, in the NWS's
 * own words for shelter from extreme wind; ours for both at once (lib/warning-advice) can't stand under its name.
 */
export function airAdvice(a: Pick<WeatherAlert, "event" | "tags" | "hazards">, t: Translator, flooding = false): AirAdvice {
  const own = adviceKind(a);
  const kind = own === "tornado" && flooding ? "wind" : own;
  const { lead, rest } = AIR_ADVICE[kind];
  const hazard = kind === "severe" || kind === "destructive" ? hazardLine(a, t) : null;
  if (!hazard) return { lead: t(lead), rest: t(rest) };
  // "For your protection" gives way to the hazard, which says why.
  return { lead: hazard, rest: kind === "severe" ? capital(t(rest)) : `${t(lead)} ${t(rest)}` };
}
