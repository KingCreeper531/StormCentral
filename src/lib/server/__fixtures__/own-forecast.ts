/** A forecast of ours as the forecast server sends it, for 40 N, 90 W: for the tests of what is handed on. */
const HOURS = 72;
const each = <T>(value: (i: number) => T, n = HOURS) => Array.from({ length: n }, (_, i) => value(i));

export function ownForecast(run: unknown = Date.now() - 3_600_000) {
  const hourly: Record<string, (number | null)[]> = { time: each((i) => 1_800_000_000 + 3_600 * i), temp: each((i) => 5 + 4 * Math.sin(i / 4)), cape: each(() => null), visibility: each(() => 16_000), pressureMsl: each(() => 1_013), surfacePressure: each(() => 990) };
  for (const key of ["rh", "dewPoint", "feelsLike", "precipProb", "precip", "snowfall", "code", "cloud", "cloudLow", "cloudMid", "cloudHigh", "wind10", "wind80", "wind120", "wind180", "dir10", "dir80", "dir120", "dir180", "gust10", "uv", "isDay"]) hourly[key] = each(() => 1);
  const daily: Record<string, (number | null)[]> = { time: each((i) => 1_800_000_000 + 86_400 * i, 3) };
  for (const key of ["code", "tMax", "tMin", "sunrise", "sunset", "uvMax", "precipSum", "precipProbMax", "windMax", "gustMax", "windDir", "daylight"]) daily[key] = each(() => 2, 3);
  const current: Record<string, number | null> = { time: 1_800_000_000, temp: 4, rh: 60, feelsLike: 2, isDay: 1, precip: 0, code: 3, cloud: 90, pressureMsl: 1_013, surfacePressure: 990, windSpeed: 4, windDir: 200, windGust: 12 };
  return { lat: 40, lon: -90, us: true, elevation: 200, timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: 1_800_000_000_000, current, hourly, daily, minutely15: null, source: "own", codes: hourly.code, run };
}
