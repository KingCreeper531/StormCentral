/**
 * How much cloud has which word: the one place that knows. The limits are the National Weather Service's (its forecast
 * terms at weather.gov/ppg/forecast_terms and weather.gov/ajk/ForecastTerms: to 1/8 clear, to 3/8 mostly clear, to 5/8
 * partly cloudy, to 7/8 mostly cloudy, above that cloudy); other offices' pages differ by up to one eighth. Pure.
 */

/** The sky's weather codes. MOSTLY_CLOUDY is ours: the WMO's list has no such word, and no source sends a 4. */
export const CLEAR = 0;
export const MOSTLY_CLEAR = 1;
export const PARTLY_CLOUDY = 2;
export const CLOUDY = 3;
export const MOSTLY_CLOUDY = 4;
/** From the least to the most cloud: the codes themselves aren't in that order. */
export const BY_CLOUD = [CLEAR, MOSTLY_CLEAR, PARTLY_CLOUDY, MOSTLY_CLOUDY, CLOUDY] as const;
export type SkyCode = (typeof BY_CLOUD)[number];

/** Up to so much of the sky, in percent, for each of BY_CLOUD but the last. */
export const UP_TO = [12.5, 37.5, 62.5, 87.5] as const;

/** The code for an amount of cloud in percent. */
export function skyCode(cloud: number): SkyCode {
  const i = UP_TO.findIndex((limit) => cloud <= limit);
  return BY_CLOUD[i < 0 ? BY_CLOUD.length - 1 : i]!;
}

export const isSky = (code: number | null | undefined): code is SkyCode => BY_CLOUD.some((c) => c === code);

/**
 * A code with the word its amount of cloud has. Only a sky's word is changed, never rain, snow, thunder or fog. Without
 * an amount the source's own word stays.
 */
export const withSky = (code: number | null, cloud: number | null | undefined): number | null => (isSky(code) && cloud != null && Number.isFinite(cloud) ? skyCode(cloud) : code);

/** The more clouded of two skies. */
export const moreCloud = (a: SkyCode, b: SkyCode): SkyCode => (BY_CLOUD.indexOf(a) >= BY_CLOUD.indexOf(b) ? a : b);

/**
 * Environment Canada's pictures of a dry sky, by day and by night. Its pages give no amount, only these and their words.
 * 4, 5, 34 and 35 are a sky that clouds over or clears up.
 */
export const CANADA_SKY: Readonly<Record<number, SkyCode>> = {
  0: CLEAR, 30: CLEAR,
  1: MOSTLY_CLEAR, 31: MOSTLY_CLEAR,
  2: PARTLY_CLOUDY, 32: PARTLY_CLOUDY, 4: PARTLY_CLOUDY, 34: PARTLY_CLOUDY, 5: PARTLY_CLOUDY, 35: PARTLY_CLOUDY, 22: PARTLY_CLOUDY,
  3: MOSTLY_CLOUDY, 33: MOSTLY_CLOUDY,
  10: CLOUDY,
};
