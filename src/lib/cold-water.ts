/**
 * Whether water is cold enough to say so. "Cold shock can be just as severe and dangerous from water temperatures of
 * 50-60°F as it is from water at 35°F" (weather.gov/safety/coldwater): so under 60 °F where a gauge measured it. An
 * estimate from the air is off by 5 °F half the time; for one it has to be under 50 °F, our own choice.
 * How long somebody lasts isn't said: the first minutes are the danger, and a number of hours would read as time left.
 */
export const isColdWater = (tempC: number | null, estimated: boolean): boolean => tempC !== null && tempC * 1.8 + 32 < (estimated ? 50 : 60) - 1e-6;

export const COLD_WATER_URL = "https://www.weather.gov/safety/coldwater";
