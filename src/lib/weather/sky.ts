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

/** The code for an amount of cloud in percent. Written short, as every page that shows the weather has it from the start. */
export const skyCode = (cloud: number): SkyCode => (cloud <= 12.5 ? CLEAR : cloud <= 37.5 ? MOSTLY_CLEAR : cloud <= 62.5 ? PARTLY_CLOUDY : cloud <= 87.5 ? MOSTLY_CLOUDY : CLOUDY);

export const isSky = (code: number | null | undefined): code is SkyCode => code != null && code <= MOSTLY_CLOUDY;

/**
 * A code with the word its amount of cloud has. Only a sky's word is changed, never rain, snow, thunder or fog. Without
 * an amount the source's own word stays.
 */
export const withSky = (code: number | null, cloud: number | null | undefined): number | null => (isSky(code) && cloud != null ? skyCode(cloud) : code);

/** The most clouded of these codes, or what is no sky (fog) where there's any: undefined without one. */
export const moreCloud = (codes: readonly number[]): number | undefined => [...codes].sort((a, b) => rank(b) - rank(a))[0];
const rank = (code: number) => (code === CLOUDY ? 4.5 : code);
