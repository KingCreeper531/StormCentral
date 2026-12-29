/**
 * The National Weather Service's forecast for when Open-Meteo doesn't answer, with what it says about a place kept for a
 * week: what a page asks for along with the forecast (lib/forecast-load), in one file. The background runner has only
 * the first of them.
 */
export { fetchNwsForecast, nwsGrid } from "./nws-forecast";
export { nwsPoint } from "./nws-point";
