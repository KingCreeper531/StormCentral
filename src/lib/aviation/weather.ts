import { translator, type Translator } from "../i18n/core";

/** The present weather in a METAR or TAF ("-TSRA"): read, and in words. Apart from the rest of the decoder, for Radar's sentence needs only this. */

export type WxIntensity = "light" | "heavy" | "vicinity";

/** One present-weather group, e.g. "-TSRA". */
export interface WxGroup {
  code: string;
  intensity: WxIntensity | null;
  /** MI, PR, BC, DR, BL, SH, TS or FZ. */
  descriptor: string | null;
  /** RA, SN, BR, FG… in the order given. */
  phenomena: string[];
  /** Thunder beside what the rest says, at the airport or up to 10 miles off: "TSFZRA", and "-VCTSRA" (light rain here, thunder nearby). */
  thunder?: "here" | "nearby";
}

const DESCRIPTORS = ["MI", "PR", "BC", "DR", "BL", "SH", "TS", "FZ"];
const PHENOMENA = ["DZ", "RA", "SN", "SG", "IC", "PL", "GR", "GS", "UP", "BR", "FG", "FU", "VA", "DU", "SA", "HZ", "PY", "PO", "SQ", "FC", "SS", "DS"];
const [ONE, SOME] = [DESCRIPTORS.join("|"), `(?:${PHENOMENA.join("|")})`];
const WX = new RegExp(`^(\\+|-|VC)?(${ONE})?(${SOME}*)$`);
/** Two or three in one, against the rules, but stations send them: "VCTSRA" or "-VCTSRA" 113 times in five states in one week of July 2026. */
const WITH_THUNDER = new RegExp(`^(\\+|-)?(TS(?=FZ)|VCTS)(FZ)?(${SOME}+)$`);

export function parseWeather(token: string): WxGroup | null {
  const both = token.match(WITH_THUNDER);
  if (both) {
    const [, sign = "", where, descriptor = "", rest] = both;
    return { ...parseWeather(sign + descriptor + rest)!, code: token, thunder: where === "TS" ? "here" : "nearby" };
  }
  const m = token.match(WX);
  if (!m) return null;
  const [, sign, descriptor, rest] = m;
  // "-" alone, or a sign with nothing after it, isn't weather.
  if (!descriptor && !rest) return null;
  const phenomena = rest ? (rest.match(/.{2}/g) ?? []) : [];
  return {
    code: token,
    intensity: sign === "-" ? "light" : sign === "+" ? "heavy" : sign === "VC" ? "vicinity" : null,
    descriptor: descriptor ?? null,
    phenomena,
  };
}

/** Present-weather names (English keys, translated by the caller's `t`). */
export const WX_NAMES: Record<string, string> = {
  DZ: "Drizzle",
  RA: "Rain",
  SN: "Snow",
  SG: "Snow grains",
  IC: "Ice crystals",
  PL: "Ice pellets",
  GR: "Hail",
  GS: "Small hail",
  UP: "Unknown precipitation",
  BR: "Mist",
  FG: "Fog",
  FU: "Smoke",
  VA: "Volcanic ash",
  DU: "Dust",
  SA: "Sand",
  HZ: "Haze",
  PY: "Spray",
  PO: "Dust whirls",
  SQ: "Squalls",
  FC: "Funnel cloud",
  SS: "Sandstorm",
  DS: "Duststorm",
};

/** How a descriptor wraps the weather it describes. */
const DESCRIPTOR_TEMPLATE: Record<string, string> = {
  MI: "Shallow {wx}",
  PR: "Partial {wx}",
  BC: "Patches of {wx}",
  DR: "Drifting {wx}",
  BL: "Blowing {wx}",
  SH: "{wx} showers",
  TS: "Thunderstorm with {wx}",
  FZ: "Freezing {wx}",
};
const DESCRIPTOR_ALONE: Record<string, string> = { TS: "Thunderstorm", SH: "Showers" };
const INTENSITY_TEMPLATE: Record<WxIntensity, string> = { light: "Light {wx}", heavy: "Heavy {wx}", vicinity: "{wx} nearby" };

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "-TSRA" → "Thunderstorm with light rain", "+FC" → "Tornado or waterspout", "VCSH" → "Showers nearby". */
export function weatherText({ thunder, ...w }: WxGroup, t: Translator = translator("en"), wxNames = WX_NAMES): string {
  if (thunder) {
    const wx = lowerFirst(weatherText(w, t, wxNames));
    return thunder === "here" ? upperFirst(t(DESCRIPTOR_TEMPLATE.TS!, { wx })) : t("{a} and {b}", { a: upperFirst(wx), b: lowerFirst(t(INTENSITY_TEMPLATE.vicinity, { wx: t(DESCRIPTOR_ALONE.TS!) })) });
  }
  if (w.intensity === "heavy" && w.phenomena.length === 1 && w.phenomena[0] === "FC" && !w.descriptor) return t("Tornado or waterspout");
  const names = w.phenomena.map((p) => t(wxNames[p] ?? p));
  let wx = names.length ? names.reduce((a, b) => t("{a} and {b}", { a, b: lowerFirst(b) })) : "";
  const intensity = w.intensity ? INTENSITY_TEMPLATE[w.intensity] : null;
  // A thunderstorm's intensity is its rain's: "-TSRA" is a thunderstorm with light rain.
  if (w.descriptor === "TS" && wx && intensity && w.intensity !== "vicinity") {
    return upperFirst(t(DESCRIPTOR_TEMPLATE.TS!, { wx: lowerFirst(t(intensity, { wx: lowerFirst(wx) })) }));
  }
  if (w.descriptor) wx = wx ? t(DESCRIPTOR_TEMPLATE[w.descriptor]!, { wx: lowerFirst(wx) }) : t(DESCRIPTOR_ALONE[w.descriptor] ?? w.descriptor);
  if (intensity && wx) wx = t(intensity, { wx: lowerFirst(wx) });
  return upperFirst(wx || w.code);
}
